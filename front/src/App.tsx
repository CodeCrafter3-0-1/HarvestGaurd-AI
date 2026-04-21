import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck, Thermometer, Droplets, Activity, AlertTriangle,
  MapPin, Navigation, LayoutDashboard, Map as MapIcon,
  Plus, Trash2, Undo, ChevronRight, Bell, CheckCircle2,
  Building2, ShoppingBag, Warehouse, Zap, X, Cpu
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { AreaChart, Area, ResponsiveContainer, Tooltip } from 'recharts';
import { Map, Marker, Overlay } from 'pigeon-maps';
import { useRef } from 'react';

// OpenStreetMap tile provider (Google Maps-style)
const osmProvider = (x: number, y: number, z: number) =>
  `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ── GPS Coordinates (editable by user) ──────────────────────────────────────
const COORDS: Record<string, [number, number]> = {
  // Punjab
  'Ludhiana Mandi':       [30.9010, 75.8573],
  'Amritsar Mandi':       [31.6340, 74.8723],
  'Jalandhar Mandi':      [31.3260, 75.5762],
  'Patiala Mandi':        [30.3398, 76.3869],
  'Bathinda Mandi':       [30.2110, 74.9455],
  'Phagwara Agri Hub':    [31.2247, 75.7720],
  'Punjab Mandi':         [30.9010, 75.8573],
  // Haryana
  'Chandigarh Hub':       [30.7333, 76.7794],
  'Ambala Cantt':         [30.3343, 76.8400],
  'Karnal Mandi':         [29.6857, 76.9905],
  'Kurukshetra Mandi':    [29.9695, 76.8783],
  'Hisar Mandi':          [29.1492, 75.7217],
  'Rohtak Mandi':         [28.8955, 76.5673],
  'Panipat Mandi':        [29.3909, 76.9635],
  // Delhi / UP
  'Azadpur Mandi, Delhi': [28.7159, 77.1728],
  'Delhi Distribution':   [28.6139, 77.2090],
  'Ghazipur Mandi':       [28.6415, 77.3109],
  'Agra Mandi':           [27.1767, 78.0081],
  'Meerut Mandi':         [28.9845, 77.7064],
  // Rajasthan
  'Jaipur Sabji Mandi':   [26.9124, 75.7873],
  // Buyers / cold storage
  'Karnal Cold Storage':  [29.6900, 76.9800],
  'Ambala Wholesale Mkt': [30.3700, 76.7800],
  'Rajpura Retail Hub':   [30.4800, 76.5900],
  'Patiala FPO Center':   [30.3398, 76.3869],
  'Ropar Agri Depot':     [30.9647, 76.5179],
};

// ── Buyer Profiles ───────────────────────────────────────────────────────────
interface Buyer {
  id: string;
  name: string;
  type: 'cold_storage' | 'wholesale' | 'retail' | 'fpo';
  icon: string;
  location: string;             // must exist in COORDS
  distanceKm: number;
  etaMin: number;
  priceMultiplier: number;      // relative to base produce price
  minFreshnessRequired: number; // won't buy below this
  phone: string;
  offerPrice?: number;         // Dynamically calculated for negotiation
}

const BUYERS: Buyer[] = [
  { id:'b1', name:'Karnal Cold Storage',  type:'cold_storage', icon:'🏭', location:'Karnal Cold Storage',  distanceKm:18, etaMin:22, priceMultiplier:0.92, minFreshnessRequired:40, phone: "98765-43001" },
  { id:'b2', name:'Ambala Wholesale Mkt', type:'wholesale',    icon:'🏪', location:'Ambala Wholesale Mkt', distanceKm:32, etaMin:38, priceMultiplier:0.97, minFreshnessRequired:60, phone: "98124-55021"  },
  { id:'b3', name:'Rajpura Retail Hub',   type:'retail',       icon:'🛒', location:'Rajpura Retail Hub',   distanceKm:45, etaMin:55, priceMultiplier:1.05, minFreshnessRequired:75, phone: "94178-22334"  },
  { id:'b4', name:'Patiala FPO Center',   type:'fpo',          icon:'🤝', location:'Patiala FPO Center',   distanceKm:28, etaMin:34, priceMultiplier:0.95, minFreshnessRequired:50, phone: "98722-11456"  },
  { id:'b5', name:'Ropar Agri Depot',     type:'cold_storage', icon:'❄️', location:'Ropar Agri Depot',     distanceKm:22, etaMin:26, priceMultiplier:0.90, minFreshnessRequired:35, phone: "99145-88770"  },
];

// ── Produce Master ────────────────────────────────────────────────────────────
interface Produce {
  id: string; name: string; icon: string;
  safeTempRange: [number, number]; 
  upperThreshold: number;
  lowerThreshold?: number;
  humidity: [number, number];
  pricePerKg: number; weight: string; freshness: number;
}

const PRODUCE_MASTER: Produce[] = [
  { id:'p1',  name:'Tomatoes (Ripe)', icon:'🍅', safeTempRange:[13,18], humidity:[90,95], pricePerKg:35,  weight:'120 kg', freshness:100, upperThreshold:20, lowerThreshold:7 },
  { id:'p2',  name:'Spinach',        icon:'🥬', safeTempRange:[0,2],   humidity:[95,100],pricePerKg:60,  weight:'80 kg',  freshness:100, upperThreshold:5 },
  { id:'p3',  name:'Onions',         icon:'🧅', safeTempRange:[0,5],   humidity:[65,70], pricePerKg:30,  weight:'450 kg', freshness:100, upperThreshold:10 },
  { id:'p4',  name:'Apples',         icon:'🍎', safeTempRange:[0,4],   humidity:[90,95], pricePerKg:120, weight:'200 kg', freshness:100, upperThreshold:4 },
  { id:'p5',  name:'Bananas',        icon:'🍌', safeTempRange:[13,14], humidity:[90,95], pricePerKg:80,  weight:'300 kg', freshness:100, upperThreshold:20, lowerThreshold:12 },
  { id:'p6',  name:'Mangoes',        icon:'🥭', safeTempRange:[13,15], humidity:[85,90], pricePerKg:250, weight:'150 kg', freshness:100, upperThreshold:18 },
  { id:'p7',  name:'Grapes',         icon:'🍇', safeTempRange:[-1,0],  humidity:[80,85], pricePerKg:150, weight:'100 kg', freshness:100, upperThreshold:5 },
  { id:'p8',  name:'Potatoes',       icon:'🥔', safeTempRange:[4,10],  humidity:[90,95], pricePerKg:25,  weight:'500 kg', freshness:100, upperThreshold:15 },
  { id:'p9',  name:'Cucumbers',      icon:'🥒', safeTempRange:[10,13], humidity:[90,95], pricePerKg:45,  weight:'250 kg', freshness:100, upperThreshold:15, lowerThreshold:10 },
  { id:'p10', name:'Eggplants',      icon:'🍆', safeTempRange:[8,12],  humidity:[90,95], pricePerKg:55,  weight:'180 kg', freshness:100, upperThreshold:14, lowerThreshold:8 },
  { id:'p11', name:'Mushrooms',      icon:'🍄', safeTempRange:[0,2],   humidity:[90,95], pricePerKg:220, weight:'50 kg',  freshness:100, upperThreshold:5 },
  { id:'p12', name:'Carrots',        icon:'🥕', safeTempRange:[0,1],   humidity:[98,100],pricePerKg:40,  weight:'350 kg', freshness:100, upperThreshold:4 },
];

interface CrateData {
  id: string;
  crop: string;
  qty: string;
  sensors: { temp: number; humidity: number; freshness: number; gas: number };
  status: 'fresh' | 'degrading' | 'spoiled';
  timeToSpoil: string; // "3h", "12h", etc.
}

interface TruckData {
  id: string; status: 'active'|'idle'|'warning';
  origin: string; destination: string;
  routePct: number;
  sensors: { temp: number; humidity: number; freshness: number };
  produce: Produce[];
  crates: CrateData[];
  history: { time:string; temp:number; freshness:number }[];
  isJourneyStarted: boolean;
  isRerouted: boolean;
  reroutedTo?: string;
}

function makeCrate(id: string, crop: string, qty: string): CrateData {
  return {
    id, crop, qty,
    sensors: { temp: 4.5, humidity: 75, freshness: 100, gas: 300 },
    status: 'fresh',
    timeToSpoil: '24h+'
  };
}

function makeTruck(id: string, origin: string, destination: string, produce: Produce[]): TruckData {
  // Initialize with 4 default crates of Carrots
  const defaultCrates = Array.from({length: 4}, (_, i) => 
    makeCrate(`CRATE-${(i+1).toString().padStart(2, '0')}`, 'Carrots', '40kg')
  );
  return { id, status:'active', origin, destination, routePct:0, sensors:{temp:4.2,humidity:72,freshness:100}, produce, crates: defaultCrates, history:[], isJourneyStarted:false, isRerouted:false };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function lerp(a:[number,number], b:[number,number], t:number): [number,number] {
  return [a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t];
}

function getDistance(p1: [number, number], p2: [number, number]) {
  if (!p1 || !p2) return 0;
  const [lat1, lon1] = p1;
  const [lat2, lon2] = p2;
  // Simple approximation: 1 degree approx 111km
  return Math.sqrt(Math.pow(lat1 - lat2, 2) + Math.pow(lon1 - lon2, 2)) * 111;
}

function typeLabel(t: Buyer['type'], lang: string) {
  if (lang === 'pa') return { cold_storage:'ਕੋਲਡ ਸਟੋਰੇਜ', wholesale:'ਹੋਲਸੇਲ', retail:'ਰਿਟੇਲ', fpo:'ਐਫ.ਪੀ.ਓ.' }[t];
  if (lang === 'hi') return { cold_storage:'कोल्ड स्टोरेज', wholesale:'थोक बाजार', retail:'रिटेल', fpo:'ऍफ़.पि.ओ.' }[t];
  return { cold_storage:'Cold Storage', wholesale:'Wholesale', retail:'Retail', fpo:'FPO' }[t];
}

function typeColor(t: Buyer['type']) {
  return { cold_storage:'text-blue-400', wholesale:'text-amber-400', retail:'text-emerald-400', fpo:'text-purple-400' }[t];
}

// ── Translations ────────────────────────────────────────────────────────────
const TRANSLATIONS = {
  en: {
    brand_1: "HARVEST",
    brand_2: "GUARD AI",
    landing_sub: "Monitor freshness, track trucks live, and reroute to the best buyer — before your crop loses value.",
    enter_hub: "GO TO DASHBOARD",
    fleet_admin: "FLEET ADMIN",
    active_fleet: "Active Fleet",
    shipments: "Shipments",
    live_map: "Live Map",
    awaiting_start: "AWAITING START",
    journey_active: "JOURNEY ACTIVE",
    start_monitoring: "START MONITORING",
    in_route: "IN ROUTE",
    origin: "ORIGIN",
    destination: "DESTINATION",
    int_temp: "INT. TEMP",
    humidity: "HUMIDITY",
    quality_score: "QUALITY SCORE",
    cargo_mgmt: "Active Cargo Management",
    add_crop: "Add Crop",
    timeline: "Freshness Timeline",
    reroute_opts: "Reroute Options",
    smart_reroute: "Smart Rerouting",
    nearby_buyers: "Nearby Buyers",
    best_offer: "Best Offer",
    reroute_here: "Reroute Truck Here",
    select_crop: "SELECT CROP",
    set_route: "Set Truck Route",
    critical_alert: "Critical Alert",
    reroute_now: "REROUTE NOW — Find Best Buyer",
    dismiss: "Dismiss Alert (I'll Handle It)",
    freshness: "Freshness",
    temp: "Temp",
    progress: "Progress",
    status: "Status",
    rerouted_to: "REROUTED TO",
    best_price_first: "Best price first",
    apply_route: "Apply Route to",
    select_origin: "Select origin city / mandi…",
    select_dest: "Select destination city / mandi…",
    route_preview: "Route Preview",
    reset_warning: "Route will reset journey progress",
    truck_rerouted: "Truck Rerouted!",
    critical_freshness: "Critical Freshness",
    live_feed: "Live Feed",
    freshness_dropped: "Freshness dropped to",
    consider_reroute: "consider rerouting to a nearby buyer to maximise value.",
    alert_action: "View Buyers →",
  },
  pa: {
    brand_1: "HARVEST",
    brand_2: "GUARD AI",
    landing_sub: "ਤਾਜ਼ਗੀ ਦੀ ਨਿਗਰਾਨੀ ਕਰੋ, ਟਰੱਕਾਂ ਨੂੰ ਲਾਈਵ ਟਰੈਕ ਕਰੋ, ਅਤੇ ਫਸਲ ਖਰਾਬ ਹੋਣ ਤੋਂ ਪਹਿਲਾਂ ਵਧੀਆ ਖਰੀਦਦਾਰ ਲੱਭੋ।",
    enter_hub: "ਡੈਸ਼ਬੋਰਡ ਤੇ ਜਾਓ",
    fleet_admin: "ਬੇੜਾ ਪ੍ਰਬੰਧਕ",
    active_fleet: "ਸਰਗਰਮ ਬੇੜਾ",
    shipments: "ਸ਼ਿਪਮੈਂਟਸ",
    live_map: "ਲਾਈਵ ਨਕਸ਼ਾ",
    awaiting_start: "ਸ਼ੁਰੂਆਤ ਦੀ ਉਡੀਕ",
    journey_active: "ਯਾਤਰਾ ਚਾਲੂ ਹੈ",
    start_monitoring: "ਨਿਗਰਾਨੀ ਸ਼ੁਰੂ ਕਰੋ",
    in_route: "ਰਸਤੇ ਵਿੱਚ",
    origin: "ਸਰੋਤ",
    destination: "ਮੰਜ਼ਿਲ",
    int_temp: "ਅੰਦਰੂਨੀ ਤਾਪਮਾਨ",
    humidity: "ਨਮੀ",
    quality_score: "ਗੁਣਵੱਤਾ ਸਕੋਰ",
    cargo_mgmt: "ਸਰਗਰਮ ਕਾਰਗੋ ਪ੍ਰਬੰਧਨ",
    add_crop: "ਫਸਲ ਸ਼ਾਮਲ ਕਰੋ",
    timeline: "ਤਾਜ਼ਗੀ ਸਮਾਂ-ਰੇਖਾ",
    reroute_opts: "ਰੂਟ ਬਦਲਣ ਦੇ ਵਿਕਲਪ",
    smart_reroute: "ਸਮਾਰਟ ਰੂਟਿੰਗ",
    nearby_buyers: "ਨੇੜਲੇ ਖਰੀਦਦਾਰ",
    best_offer: "ਵਧੀਆ ਪੇਸ਼ਕਸ਼",
    reroute_here: "ਟਰੱਕ ਨੂੰ ਇੱਥੇ ਭੇਜੋ",
    select_crop: "ਫਸਲ ਚੁਣੋ",
    set_route: "ਰੂਟ ਸੈੱਟ ਕਰੋ",
    critical_alert: "ਗੰਭੀਰ ਚੇਤਾਵਨੀ",
    reroute_now: "ਹੁਣੇ ਰੂਟ ਬਦਲੋ - ਵਧੀਆ ਖਰੀਦਦਾਰ ਲੱਭੋ",
    dismiss: "ਚੇਤਾਵਨੀ ਹਟਾਓ",
    freshness: "ਤਾਜ਼ਗੀ",
    temp: "ਤਾਪਮਾਨ",
    progress: "ਪ੍ਰਗਤੀ",
    status: "ਸਥਿਤੀ",
    rerouted_to: "ਨਵਾਂ ਰੂਟ",
    best_price_first: "ਸਭ ਤੋਂ ਵਧੀਆ ਕੀਮਤ ਪਹਿਲਾਂ",
    apply_route: "ਰੂਟ ਲਾਗੂ ਕਰੋ",
    select_origin: "ਸਰੋਤ ਸ਼ਹਿਰ / ਮੰਡੀ ਚੁਣੋ...",
    select_dest: "ਮੰਜ਼ਿਲ ਸ਼ਹਿਰ / ਮੰਡੀ ਚੁਣੋ...",
    route_preview: "ਰੂਟ ਦੀ ਝਲਕ",
    reset_warning: "ਰੂਟ ਯਾਤਰਾ ਦੀ ਪ੍ਰਗਤੀ ਨੂੰ ਰੀਸੈਟ ਕਰੇਗਾ",
    truck_rerouted: "ਟਰੱਕ ਦਾ ਰੂਟ ਬਦਲਿਆ ਗਿਆ!",
    critical_freshness: "ਗੁਣਵੱਤਾ ਬਹੁਤ ਘੱਟ ਹੈ",
    live_feed: "ਲਾਈਵ ਫੀਡ",
    freshness_dropped: "ਤਾਜ਼ਗੀ ਘਟ ਕੇ",
    consider_reroute: "ਵਧੀਆ ਕੀਮਤ ਲਈ ਰੂਟ ਬਦਲਣ ਤੇ ਵਿਚਾਰ ਕਰੋ।",
    alert_action: "ਖਰੀਦਦਾਰ ਦੇਖੋ →",

    // Cities / Mandis
    'Ludhiana Mandi': 'ਲੁਧਿਆਣਾ ਮੰਡੀ',
    'Amritsar Mandi': 'ਅੰਮ੍ਰਿਤਸਰ ਮੰਡੀ',
    'Jalandhar Mandi': 'ਜਲੰਧਰ ਮੰਡੀ',
    'Patiala Mandi': 'ਪਾਤਿਆਲਾ ਮੰਡੀ',
    'Bathinda Mandi': 'ਬਠਿੰਡਾ ਮੰਡੀ',
    'Phagwara Agri Hub': 'ਫਗਵਾੜਾ ਐਗਰੀ ਹੱਬ',
    'Punjab Mandi': 'ਪੰਜਾਬ ਮੰਡੀ',
    'Chandigarh Hub': 'ਚੰਡੀਗੜ੍ਹ ਹੱਬ',
    'Ambala Cantt': 'ਅੰਬਾਲਾ ਕੈਂਟ',
    'Karnal Mandi': 'ਕਰਨਾਲ ਮੰਡੀ',
    'Kurukshetra Mandi': 'ਕੁਰੂਕਸ਼ੇਤਰ ਮੰਡੀ',
    'Hisar Mandi': 'ਹਿਸਾਰ ਮੰਡੀ',
    'Rohtak Mandi': 'ਰੋਹਤਕ ਮੰਡੀ',
    'Panipat Mandi': 'ਪਾਨੀਪਤ ਮੰਡੀ',
    'Azadpur Mandi, Delhi': 'ਆਜ਼ਾਦਪੁਰ ਮੰਡੀ, ਦਿੱਲੀ',
    'Delhi Distribution': 'ਦਿੱਲੀ ਡਿਸਟ੍ਰੀਬਿਊਸ਼ਨ',
    'Ghazipur Mandi': 'ਗਾਜ਼ੀਪੁਰ ਮੰਡੀ',
    'Agra Mandi': 'ਆਗਰਾ ਮੰਡੀ',
    'Meerut Mandi': 'ਮੇਰਠ ਮੰਡੀ',
    'Jaipur Sabji Mandi': 'ਜੈਪੁਰ ਸਬਜ਼ੀ ਮੰਡੀ',
    'Karnal Cold Storage': 'ਕਰਨਾਲ ਕੋਲਡ ਸਟੋਰੇਜ',
    'Ambala Wholesale Mkt': 'ਅੰਬਾਲਾ ਹੋਲਸੇਲ ਮਾਰਕੀਟ',
    'Rajpura Retail Hub': 'ਰਾਜਪੁਰਾ ਰਿਟੇਲ ਹੱਬ',
    'Patiala FPO Center': 'ਪਾਤਿਆਲਾ ਐਫ.ਪੀ.ਓ. ਸੈਂਟਰ',
    'Ropar Agri Depot': 'ਰੋਪੜ ਐਗਰੀ ਡਿਪੂ',

    // Produce Names
    'Tomatoes': 'ਟਮਾਟਰ',
    'Spinach': 'ਪਾਲਕ',
    'Onions': 'ਪਿਆਜ਼',
    'Broccoli': 'ਬ੍ਰੋਕਲੀ',
    'Apples': 'ਸੇਬ',
    'Mangoes': 'ਅੰਬ',
    'Strawberries': 'ਸਟ੍ਰਾਬੇਰੀ',
    'Mushrooms': 'ਮਸ਼ਰੂਮ',
    'Capsicum': 'ਸ਼ਿਮਲਾ ਮਿਰਚ',
    'Cucumber': 'ਖੀਰਾ',
    'Grapes': 'ਅੰਗੂਰ',
    'Cauliflower': 'ਫੁੱਲ ਗੋਭੀ',

    // Helper labels
    'cold_storage': 'ਕੋਲਡ ਸਟੋਰੇਜ',
    'wholesale': 'ਹੋਲਸੇਲ',
    'retail': 'ਰਿਟੇਲ',
    'fpo': 'ਐਫ.ਪੀ.ਓ.',
  },
  hi: {
    brand_1: "HARVEST",
    brand_2: "GUARD AI",
    landing_sub: "ताजगी की निगरानी करें, ट्रकों को लाइव ट्रैक करें, और फसल खराब होने से पहले सबसे अच्छे खरीदार खोजें।",
    enter_hub: "डैशबोर्ड पर जाएँ",
    fleet_admin: "बेड़ा प्रबंधक",
    active_fleet: "सक्रिय बेड़ा",
    shipments: "शिपमेंट",
    live_map: "लाइव नक्शा",
    awaiting_start: "प्रारंभ की प्रतीक्षा",
    journey_active: "यात्रा सक्रिय है",
    start_monitoring: "निगरानी शुरू करें",
    in_route: "रास्ते में",
    origin: "स्रोत",
    destination: "गंतव्य",
    int_temp: "आंतरिक तापमान",
    humidity: "नमी",
    quality_score: "गुणवत्ता स्कोर",
    cargo_mgmt: "सक्रिय कार्गो प्रबंधन",
    add_crop: "फसल जोड़ें",
    timeline: "ताजगी समय-रेखा",
    reroute_opts: "रूट बदलने के विकल्प",
    smart_reroute: "स्मार्ट रूटिंग",
    nearby_buyers: "नजदीकी खरीदार",
    best_offer: "सर्वश्रेष्ठ ऑफर",
    reroute_here: "ट्रक को यहाँ भेजें",
    select_crop: "फसल चुनें",
    set_route: "रूट सेट करें",
    critical_alert: "गंभीर चेतावनी",
    reroute_now: "अभी रूट बदलें - सबसे अच्छा खरीदार खोजें",
    dismiss: "चेतावनी हटाएँ",
    freshness: "ताजगी",
    temp: "तापमान",
    progress: "प्रगति",
    status: "स्थिति",
    rerouted_to: "नया रूट",
    best_price_first: "सबसे अच्छी कीमत पहले",
    apply_route: "रूट लागू करें",
    select_origin: "स्रोत शहर / मंडी चुनें...",
    select_dest: "गंतव्य शहर / मंडी चुनें...",
    route_preview: "रूट पूर्वावलोकन",
    reset_warning: "रूट यात्रा की प्रगति को रीसेट कर देगा",
    truck_rerouted: "ट्रक का रूट बदल दिया गया!",
    critical_freshness: "गुणवत्ता बहुत कम है",
    live_feed: "लाइव फीड",
    freshness_dropped: "ताजगी गिरकर",
    consider_reroute: "बेहतर कीमत के लिए रूट बदलने पर विचार करें।",
    alert_action: "खरीदार देखें →",

    // Cities / Mandis
    'Ludhiana Mandi': 'लुधियाणा मंडी',
    'Amritsar Mandi': 'अमृतसर मंडी',
    'Jalandhar Mandi': 'जालंधर मंडी',
    'Patiala Mandi': 'पटियाला मंडी',
    'Bathinda Mandi': 'बठिंडा मंडी',
    'Phagwara Agri Hub': 'फगवाड़ा एग्री हब',
    'Punjab Mandi': 'पंजाब मंडी',
    'Chandigarh Hub': 'चंडीगढ़ हब',
    'Ambala Cantt': 'अंबाला कैंट',
    'Karnal Mandi': 'करनाल मंडी',
    'Kurukshetra Mandi': 'कुरुक्षेत्र मंडी',
    'Hisar Mandi': 'हिसार मंडी',
    'Rohtak Mandi': 'रोहतक मंडी',
    'Panipat Mandi': 'पानीपत मंडी',
    'Azadpur Mandi, Delhi': 'आज़ादपुर मंडी, दिल्ली',
    'Delhi Distribution': 'दिल्ली डिस्ट्रीब्यूशन',
    'Ghazipur Mandi': 'गाज़ीपुर मंडी',
    'Agra Mandi': 'आगरा मंडी',
    'Meerut Mandi': 'मेरठ मंडी',
    'Jaipur Sabji Mandi': 'जयपुर सब्जी मंडी',
    'Karnal Cold Storage': 'करनाल कोल्ड स्टोरेज',
    'Ambala Wholesale Mkt': 'अंबाला थोक बाजार',
    'Rajpura Retail Hub': 'राजपुरा रिटेल हब',
    'Patiala FPO Center': 'पटियाला एफपीओ सेंटर',
    'Ropar Agri Depot': 'रोपड़ एग्री डिपो',

    // Produce Names
    'Tomatoes': 'टमाटर',
    'Spinach': 'पालक',
    'Onions': 'प्याज',
    'Broccoli': 'ब्रोकली',
    'Apples': 'सेब',
    'Mangoes': 'आम',
    'Strawberries': 'स्ट्रॉबेरी',
    'Mushrooms': 'मशरूम',
    'Capsicum': 'शिमला मिर्च',
    'Cucumber': 'खीरा',
    'Grapes': 'अंगूर',
    'Cauliflower': 'फूल गोभी',

    // Helper labels
    'cold_storage': 'कोल्ड स्टोरेज',
    'wholesale': 'थोक बाजार',
    'retail': 'रिटेल',
    'fpo': 'ऍफ़.पि.ओ.',
  }
};

// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [lang, setLang] = useState<'en'|'pa'|'hi'>('en');
  const t = (key: string) => (TRANSLATIONS[lang] as any)?.[key] || (TRANSLATIONS['en'] as any)[key] || key;

  const [view, setView] = useState<'landing'|'app'>('landing');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [trucks, setTrucks] = useState<TruckData[]>([
    makeTruck('truck-001','Ludhiana Mandi','Azadpur Mandi, Delhi',[{...PRODUCE_MASTER[0]},{...PRODUCE_MASTER[1]},{...PRODUCE_MASTER[2]}]),
  ]);
  const [activeTruckId, setActiveTruckId] = useState('truck-001');
  const [showCargoPicker, setShowCargoPicker] = useState(false);
  const [showReroutePanel, setShowReroutePanel] = useState(false);
  const [rerouteConfirmed, setRerouteConfirmed] = useState<string|null>(null);
  const [criticalAlert, setCriticalAlert] = useState(false);
  const [alertDismissed, setAlertDismissed] = useState(false);
  const [lastAlertedFreshness, setLastAlertedFreshness] = useState<number>(100);
  const [showRouteSetup, setShowRouteSetup] = useState(false);
  const [routeDraft, setRouteDraft] = useState<{origin:string; destination:string}>({origin:'', destination:''});
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // AI Negotiation State
  const [isNegotiating, setIsNegotiating] = useState(false);
  const [negLogs, setNegLogs] = useState<{from: string, msg: string}[]>([]);
  const [negStatus, setNegStatus] = useState<'searching'|'bargaining'|'finalizing'|'completed'>('searching');
  const [activeNegCrate, setActiveNegCrate] = useState<CrateData | null>(null);
  const [finalPrice, setFinalPrice] = useState(0);

  // Reroute Negotiation State
  const [globalTargetPrice, setGlobalTargetPrice] = useState<number>(35);
  const [buyerNegs, setBuyerNegs] = useState<Record<string, { userPrice: number, result: 'accepted'|'counter'|'rejected' | null, counterPrice?: number, isBargaining: boolean }>>({});

  // Derived active truck – always fresh from state
  const activeTruck = useMemo(
    () => trucks.find(t => t.id === activeTruckId) ?? trucks[0],
    [trucks, activeTruckId]
  );

  // Live GPS position interpolated from route progress
  const truckPos = useMemo((): [number,number] => {
    if (!activeTruck) return COORDS['Ludhiana Mandi'];
    const s = COORDS[activeTruck.origin]      ?? COORDS['Ludhiana Mandi'];
    const e = activeTruck.isRerouted ? (COORDS[activeTruck.reroutedTo || ''] || COORDS['Ludhiana Mandi']) : (COORDS[activeTruck.destination] ?? COORDS['Azadpur Mandi, Delhi']);
    return lerp(s, e, (activeTruck.routePct ?? 0) / 100);
  }, [activeTruck]);

  // Journey Distance Logic
  const totalDist = useMemo(() => {
    if (!activeTruck) return 0;
    const s = COORDS[activeTruck.origin];
    const e = activeTruck.isRerouted ? COORDS[activeTruck.reroutedTo || ''] : COORDS[activeTruck.destination];
    if (!s || !e) return 415; // default fallback
    return Math.round(getDistance(s, e));
  }, [activeTruck]);

  const coveredDist = Math.round(totalDist * (activeTruck?.routePct || 0) / 100);
  const leftDist = Math.max(0, totalDist - coveredDist);
  const etaMin = Math.round(leftDist * 1.5); // Simulation speed factor

  // Available buyers based on current freshness and live location
  const availableBuyers = useMemo(() => {
    const f = activeTruck?.sensors?.freshness ?? 100;
    
    // Dynamically treat all coordinates as potential buyers/diversion points
    const potentialLocations = Object.keys(COORDS).filter(loc => 
      loc !== activeTruck?.origin && 
      loc !== activeTruck?.destination
    );

    return potentialLocations
      .map(loc => {
        const coord = COORDS[loc];
        const dist  = Math.round(getDistance(truckPos, coord));
        
        // Try to find if this location already has specific buyer metadata
        const existing = BUYERS.find(b => b.location === loc);
        if (existing) {
          return {
            ...existing,
            distanceKm: dist,
            etaMin: Math.round(dist * 1.5),
            offerPrice: Math.round((activeTruck?.produce?.[0]?.pricePerKg ?? 35) * existing.priceMultiplier),
          };
        }

        // Otherwise generate realistic metadata based on location name
        const type: Buyer['type'] = loc.toLowerCase().includes('storage') || loc.toLowerCase().includes('depot') 
          ? 'cold_storage' 
          : loc.toLowerCase().includes('fpo') ? 'fpo' 
          : loc.toLowerCase().includes('retail') ? 'retail' 
          : 'wholesale';

        // Deterministic but realistic pricing/requirements for dummy mandis
        const nameHash = loc.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
        const priceMult = 0.88 + (nameHash % 15) / 100;
        const freshReq = 35 + (nameHash % 40);

        return {
          id: `dyn-${loc}`,
          name: loc,
          type,
          icon: type === 'cold_storage' ? '❄️' : type === 'fpo' ? '🤝' : type === 'retail' ? '🛒' : '🏪',
          location: loc,
          distanceKm: dist,
          etaMin: Math.round(dist * 1.5),
          priceMultiplier: priceMult,
          minFreshnessRequired: freshReq,
          offerPrice: Math.round((activeTruck?.produce?.[0]?.pricePerKg ?? 35) * priceMult),
          phone: `98${nameHash.toString().slice(0, 3)}-${(nameHash % 1000).toString().padStart(3, '0')}`
        };
      })
      .filter(b => b.distanceKm <= 150) // Wide 150km radar
      .sort((a,b) => a.distanceKm - b.distanceKm); // Proximity-First: Nearest buyers at the top
  }, [activeTruck, truckPos]);

  // Freshness alert thresholds
  // Calculate aggregate truck health
  const truckHealthScore = useMemo(() => {
    if (!activeTruck?.crates?.length) return 100;
    const total = activeTruck.crates.reduce((acc, c) => acc + c.sensors.freshness, 0);
    return Math.round(total / activeTruck.crates.length);
  }, [activeTruck?.crates]);

  const crateLevelAlerts = useMemo(() => {
    return activeTruck?.crates?.filter(c => c.sensors.freshness < 70) || [];
  }, [activeTruck?.crates]);

  const needsReroute = (truckHealthScore < 80) && (activeTruck?.isJourneyStarted ?? false);

  // Handle adding/deleting/modifying crates
  const addCrate = () => {
    setTrucks(prev => prev.map(t => {
      if (t.id !== activeTruckId) return t;
      const newId = `CRATE-${(t.crates.length + 1).toString().padStart(2, '0')}`;
      return { ...t, crates: [...t.crates, makeCrate(newId, 'Tomatoes', '40kg')] };
    }));
  };

  const updateCrateCrop = (crateId: string, crop: string) => {
    setTrucks(prev => prev.map(t => {
      if (t.id !== activeTruckId) return t;
      return { ...t, crates: t.crates.map(c => c.id === crateId ? { ...c, crop } : c) };
    }));
  };

  const updateCrateQty = (crateId: string, qty: string) => {
    setTrucks(prev => prev.map(t => {
      if (t.id !== activeTruckId) return t;
      return { ...t, crates: t.crates.map(c => c.id === crateId ? { ...c, qty } : c) };
    }));
  };

  const deleteCrate = (id: string) => {
    setTrucks(prev => prev.map(t => {
      if (t.id !== activeTruckId) return t;
      return { ...t, crates: t.crates.filter(c => c.id !== id) };
    }));
  };

  const updateTruckId = (newId: string) => {
    setTrucks(prev => prev.map(t => t.id === activeTruckId ? { ...t, id: newId } : t));
    setActiveTruckId(newId);
  };

  // Critical 60% freshness alert
  useEffect(() => {
    const freshness = activeTruck?.sensors?.freshness ?? 100;
    if (
      freshness < 60 &&
      (activeTruck?.isJourneyStarted ?? false) &&
      !alertDismissed &&
      !criticalAlert // Only trigger if not already showing
    ) {
      setCriticalAlert(true);
    }
    
    // Reset alert system if truck is reset (freshness restored)
    if (freshness > 80) {
      setAlertDismissed(false);
    }
  }, [activeTruck?.sensors?.freshness, activeTruck?.isJourneyStarted, alertDismissed, criticalAlert]);

  // ── WebSocket Connection to ESP32 Hardware ──────────────────────────────
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    // Connect to the backend WebSocket
    // TRUCK_ID must match ESP32 firmware TRUCK_ID
    const truckId = 'truck-001';
    const socket = new WebSocket(`ws://localhost:3001/ws/${truckId}`);
    ws.current = socket;

    socket.onopen = () => console.log('✓ Connected to ESP32 Data Stream for', truckId);
    socket.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      console.log('[WS] Received:', msg);
      if (msg.type === 'sensor_update') {
        const { temperature, humidity, mq135_raw, mq135_ppm, freshness } = msg.data;
        
        setTrucks(prev => prev.map(t => {
          if (t.id !== 'truck-001') return t;

          // Update ALL crates with the ESP32 sensor data
          // (In production, ESP32 would send crate-specific data)
          const updatedCrates = t.crates.map(c => {
            const cropProfile = PRODUCE_MASTER.find(p => p.name === c.crop) || PRODUCE_MASTER[0];
            const ut = cropProfile.upperThreshold || cropProfile.safeTempRange[1];
            
            // Use freshness directly from ESP32 (already calculated)
            const finalFreshness = freshness !== undefined ? freshness : 100;
            
            // AI Prediction: Estimated Time to Spoilage
            const decayPerHr = (temperature > ut) ? (temperature - ut) * 2 : 0.5;
            const hoursLeft = Math.max(1, Math.round((finalFreshness - 30) / (decayPerHr + 0.1)));

            return {
              ...c,
              sensors: { temp: temperature, humidity, gas: mq135_raw, freshness: Math.round(finalFreshness) },
              status: finalFreshness < 40 ? 'spoiled' : finalFreshness < 75 ? 'degrading' : 'fresh',
              timeToSpoil: finalFreshness < 40 ? '0h' : `${hoursLeft}h`
            } as CrateData;
          });

          const avgFreshness = Math.round(updatedCrates.reduce((acc, c) => acc + c.sensors.freshness, 0) / updatedCrates.length);

          return { 
            ...t, 
            sensors: { temp: temperature, humidity, freshness: avgFreshness },
            crates: updatedCrates
          };
        }));
      }
    };
    
    return () => socket.close();
  }, []);

  // ── Simulation ticker ────────────────────────────────────────────────────
  const tickerRef = useRef<number>(0);
  useEffect(() => {
    const id = setInterval(() => {
      setTrucks(prev => prev.map(t => {
        if (!t.isJourneyStarted) return t;
        
        const noise   = (Math.random() - 0.5) * 0.3;
        const newTemp = parseFloat(Math.max(2, t.sensors.temp + noise).toFixed(1));
        const decay   = (newTemp > 10 ? 0.12 : 0.02) / 16;
        const newFresh= Math.max(10, t.sensors.freshness - decay);
        
        // Stop movement if critical alert is displayed OR reroute panel is open
        const isHalted = criticalAlert || showReroutePanel;
        const nextPct = isHalted ? t.routePct : Math.min(100, t.routePct + 0.1);

        return {
          ...t,
          sensors: { temp: newTemp, humidity: t.sensors.humidity, freshness: Math.round(newFresh) },
          produce: t.produce.map(p => ({ ...p, freshness: Math.max(10, p.freshness - decay) })),
          history: [
            ...t.history.slice(-19),
            { time: new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}), temp: newTemp, freshness: Math.round(newFresh) }
          ],
          routePct: nextPct,
        };
      }));
    }, 250);
    return () => clearInterval(id);
  }, [criticalAlert]);

  // ── Fleet controls ────────────────────────────────────────────────────────
  const deployTruck = () => {
    const id = `TRUCK-${Math.floor(Math.random()*900+100)}`;
    const t  = makeTruck(id,'Punjab Mandi','Delhi Distribution',[{...PRODUCE_MASTER[4]}]);
    setTrucks(p => [...p, t]);
    setActiveTruckId(id);
  };

  const removeTruck = (id: string) => {
    if (trucks.length === 1) return;
    const next = trucks.find(t => t.id !== id);
    setTrucks(p => p.filter(t => t.id !== id));
    if (activeTruckId === id && next) setActiveTruckId(next.id);
  };

  // ── Journey controls ──────────────────────────────────────────────────────
  const startJourney = () => {
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId ? { ...t, isJourneyStarted: true, status: 'active' } : t)
    );
  };

  const dismissAlert = () => {
    setCriticalAlert(false);
    setAlertDismissed(true);
  };

  const resetJourney = () => {
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId
        ? { ...t, isJourneyStarted:false, routePct:0, sensors:{temp:4.2,humidity:72,freshness:100}, history:[], isRerouted:false, reroutedTo:undefined }
        : t
      )
    );
    setShowReroutePanel(false);
    setRerouteConfirmed(null);
    setCriticalAlert(false);
    setAlertDismissed(false);
  };

  // ── Cargo controls ────────────────────────────────────────────────────────
  const addCrop = (crop: Produce) => {
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId
        ? { ...t, produce: [...t.produce, { ...crop, id: `${crop.id}_${Date.now()}` }] }
        : t
      )
    );
    setShowCargoPicker(false);
  };

  const removeCrop = (cropId: string) => {
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId
        ? { ...t, produce: t.produce.filter(p => p.id !== cropId) }
        : t
      )
    );
  };

  // ── Set truck route ───────────────────────────────────────────────────────
  const openRouteSetup = () => {
    setRouteDraft({ origin: activeTruck?.origin ?? '', destination: activeTruck?.destination ?? '' });
    setShowRouteSetup(true);
  };

  const applyRoute = () => {
    if (!routeDraft.origin || !routeDraft.destination || routeDraft.origin === routeDraft.destination) return;
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId
        ? { ...t, origin: routeDraft.origin, destination: routeDraft.destination,
            isRerouted: false, reroutedTo: undefined, routePct: 0,
            isJourneyStarted: false, sensors: { temp:4.2, humidity:72, freshness:100 }, history: [] }
        : t
      )
    );
    setShowRouteSetup(false);
  };

  // ── Reroute to buyer ──────────────────────────────────────────────────────
  const rerouteTo = (buyer: typeof availableBuyers[0]) => {
    setTrucks(prev =>
      prev.map(t => t.id === activeTruckId
        ? { ...t, destination: buyer.location, isRerouted: true, reroutedTo: buyer.name, routePct: Math.min(t.routePct, 50) }
        : t
      )
    );
    setRerouteConfirmed(buyer.name);
    setShowReroutePanel(false);
  };

  // ── Landing page ──────────────────────────────────────────────────────────
  if (view === 'landing') return (
    <div className="min-h-screen bg-[#0a0c10] flex flex-col items-center justify-center p-8 relative">
      <div className="absolute inset-0 opacity-40">
        <img src="/farming_logistics_hero_1775231461187.png" className="w-full h-full object-cover"/>
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0c10] to-transparent"/>
      </div>
      <motion.div initial={{opacity:0,y:30}} animate={{opacity:1,y:0}} className="z-10 text-center">
        <h1 className="text-5xl lg:text-8xl font-black text-white italic tracking-tighter mb-8 px-4">
          {t('brand_1')} <span className="text-emerald-500">{t('brand_2')}</span>
        </h1>
        <p className="text-slate-400 text-xl mb-12 max-w-xl mx-auto">
          {t('landing_sub')}
        </p>
        <button onClick={() => setView('app')}
          className="px-16 py-8 bg-emerald-500 text-black font-black rounded-full text-2xl shadow-2xl uppercase hover:bg-emerald-400 transition-all">
          {t('enter_hub')}
        </button>
      </motion.div>
    </div>
  );

  // ── AI Negotiation Engine ────────────────────────────────────────────────
  const startNegotiation = (crate: CrateData) => {
    setActiveNegCrate(crate);
    setIsNegotiating(true);
    setNegStatus('searching');
    setNegLogs([]);
    
    const crop = PRODUCE_MASTER.find(p => p.name === crate.crop) || PRODUCE_MASTER[0];
    const basePrice = crop.pricePerKg;
    const urgencyPenalty = (100 - crate.sensors.freshness) * 0.5;
    const targetPrice = Math.round(basePrice - urgencyPenalty);

    const steps = [
      { from: 'System', msg: `🚨 Critical Alert: ${crate.crop} (${crate.id}) dropping to ${crate.sensors.freshness}% freshness.` },
      { from: 'HarvestGuard AI', msg: `Initializing contact with 3 nearby Mandis for immediate clearance...` },
      { from: 'Karnal Mandi', msg: `We see the load. 40kg of ${crate.crop}? Freshness is low. We offer ₹${Math.round(targetPrice * 0.8)}/kg.` },
      { from: 'HarvestGuard AI', msg: `Rejected. Cargo is still high-grade. Seeking ₹${targetPrice + 5}/kg for 30-min delivery.` },
      { from: 'Ambala Hub', msg: `Interested. We can do ₹${Math.round(targetPrice * 0.9)}/kg.` },
      { from: 'HarvestGuard AI', msg: `Negotiating for best value... comparing offers.` },
      { from: 'Ambala Hub', msg: `Final offer: ₹${targetPrice}/kg. Deal valid for 10 minutes only.` },
      { from: 'HarvestGuard AI', msg: `✅ DEAL SECURED: ₹${targetPrice}/kg with Ambala Hub.` },
    ];

    let currentStep = 0;
    const interval = setInterval(() => {
      if (currentStep < steps.length) {
        setNegLogs(prev => [...prev, steps[currentStep]]);
        if (currentStep === 1) setNegStatus('bargaining');
        if (currentStep === 6) setNegStatus('finalizing');
        currentStep++;
      } else {
        setNegStatus('completed');
        setFinalPrice(targetPrice);
        clearInterval(interval);
      }
    }, 1500);
  };

  const closeNegotiation = () => {
    setIsNegotiating(false);
    setActiveNegCrate(null);
  };

  const handleBuyerNeg = (buyer: Buyer) => {
    const state = buyerNegs[buyer.id] || { userPrice: buyer.offerPrice, result: null, isBargaining: false };
    setBuyerNegs(prev => ({ ...prev, [buyer.id]: { ...state, isBargaining: true } }));

    // Simulation logic: likelihood of acceptance based on freshness
    setTimeout(() => {
      const freshness = activeTruck?.sensors?.freshness ?? 100;
      const target = state.userPrice;
      const marketMax = Math.round(buyer.offerPrice * (freshness / 85));
      
      let result: 'accepted'|'counter'|'rejected' = 'rejected';
      let counter: number | undefined;

      if (target <= buyer.offerPrice) result = 'accepted';
      else if (target <= marketMax) {
        result = 'counter';
        counter = Math.round(buyer.offerPrice + (target - buyer.offerPrice) * 0.4);
      } else {
        result = 'rejected';
      }

      setBuyerNegs(prev => ({ 
        ...prev, 
        [buyer.id]: { ...prev[buyer.id], isBargaining: false, result, counterPrice: counter } 
      }));
    }, 1200);
  };

  const handleGlobalBargain = () => {
    availableBuyers.forEach(b => {
      // Set the global target for this buyer first
      setBuyerNegs(p => ({ ...p, [b.id]: { userPrice: globalTargetPrice, result: null, isBargaining: true } }));
      
      // Run the negotiation logic
      setTimeout(() => {
        const freshness = activeTruck?.sensors?.freshness ?? 100;
        const marketMax = Math.round(b.offerPrice * (freshness / 85));
        
        let result: 'accepted'|'counter'|'rejected' = 'rejected';
        let counter: number | undefined;

        if (globalTargetPrice <= b.offerPrice) result = 'accepted';
        else if (globalTargetPrice <= marketMax) {
          result = 'counter';
          counter = Math.round(b.offerPrice + (globalTargetPrice - b.offerPrice) * 0.4);
        } else {
          result = 'rejected';
        }

        setBuyerNegs(prev => ({ 
          ...prev, 
          [b.id]: { ...prev[b.id], isBargaining: false, result, counterPrice: counter } 
        }));
      }, Math.random() * 800 + 1000); // Randomized response times for realism
    });
  };

  // ── App shell ─────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#0a0c10] text-slate-200 flex flex-col lg:flex-row h-screen lg:h-screen overflow-hidden">

      {/* Mobile Sidebar Overlay */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div 
            initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[110] lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* ── Sidebar ── */}
      <aside className={cn(
        "fixed inset-y-0 left-0 w-80 bg-[#0d1117] border-r border-white/5 flex flex-col p-6 lg:p-8 z-[120] lg:z-10 transition-transform duration-300 transform lg:translate-x-0 lg:static",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex items-center justify-between lg:justify-start gap-4 mb-10 lg:mb-12 cursor-pointer">
          <div className="flex items-center gap-3" onClick={() => setView('landing')}>
            <div className="w-10 h-10 bg-emerald-500 rounded-xl flex items-center justify-center text-black font-bold text-xl">HG</div>
            <h2 className="text-xl font-black italic tracking-tighter">{t('fleet_admin')}</h2>
          </div>
          <button onClick={() => setIsSidebarOpen(false)} className="lg:hidden text-slate-500 hover:text-white transition-colors">
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Truck list */}
        <div className="mb-auto overflow-y-auto pr-1 custom-scrollbar space-y-3">
          <div className="flex justify-between items-center mb-4">
            <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">{t('active_fleet')}</p>
            <button onClick={deployTruck} className="p-1.5 bg-emerald-500 rounded-lg text-black hover:bg-emerald-400 transition-all">
              <Plus className="w-4 h-4"/>
            </button>
          </div>

          {trucks.map(truckItem => (
            <div key={truckItem.id}
              onClick={() => { setActiveTruckId(truckItem.id); setRerouteConfirmed(null); }}
              className={cn(
                'p-4 rounded-3xl border transition-all cursor-pointer group flex justify-between items-center',
                activeTruckId === truckItem.id ? 'bg-white/5 border-emerald-500/40' : 'border-transparent hover:bg-white/5'
              )}>
              <div className="flex items-center gap-3 overflow-hidden">
                <div className={cn('w-2 h-2 rounded-full shrink-0',
                  truckItem.sensors.freshness < 80 ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500')}/>
                <div className="overflow-hidden">
                  <p className="text-xs font-black uppercase text-white">{truckItem.id}</p>
                  <p className="text-[9px] text-slate-500 truncate w-40">
                    {truckItem.isRerouted ? `↪ ${t(truckItem.reroutedTo ?? '')}` : t(truckItem.destination)}
                  </p>
                </div>
              </div>
              <Trash2 onClick={e => { e.stopPropagation(); removeTruck(truckItem.id); }}
                className="w-4 h-4 text-slate-700 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all shrink-0"/>
            </div>
          ))}
        </div>

        {/* Nav */}
        <nav className="mt-8 pt-8 border-t border-white/5 space-y-2">
          {[
            { id:'dashboard', icon:LayoutDashboard, label:t('shipments') },
            { id:'map',       icon:MapIcon,          label:t('live_map')  },
          ].map(item => (
            <button key={item.id} onClick={() => setActiveTab(item.id)}
              className={cn('w-full flex items-center gap-4 px-6 py-4 rounded-3xl text-xs font-black uppercase transition-all',
                activeTab === item.id ? 'bg-emerald-500 text-black' : 'text-slate-400 hover:bg-white/5')}>
              <item.icon className="w-4 h-4"/> {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* ── Main ── */}
      <main className="flex-1 flex flex-col bg-[#0d1014] overflow-hidden relative">

        {/* Header */}
        <header className="min-h-[80px] lg:min-h-[96px] py-4 lg:py-0 border-b border-white/5 flex flex-wrap items-center justify-between px-4 lg:px-12 bg-[#0d1117]/80 backdrop-blur-xl z-20 shrink-0 gap-4">
          <div className="flex items-center gap-4">
             <button onClick={() => setIsSidebarOpen(true)} className="lg:hidden w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-white">
                <LayoutDashboard className="w-5 h-5" />
             </button>
             <div>
                <h2 className="text-sm lg:text-2xl font-black text-white italic uppercase tracking-tighter">
                  {t(activeTruck?.origin ?? '')} → {activeTruck?.isRerouted ? t(activeTruck.reroutedTo ?? '') : t(activeTruck?.destination ?? '')}
                </h2>
                <div className="text-[10px] lg:text-xs text-slate-500 flex items-center gap-2 mt-1">
                  <MapPin className="w-3 h-3"/> {lang === 'pa' ? 'ਟਰੱਕ' : 'TRUCK'}: 
                  <input 
                    value={activeTruckId}
                    onChange={(e) => updateTruckId(e.target.value)}
                    className="bg-transparent border-none outline-none font-black text-emerald-400 w-20 lg:w-24 hover:bg-white/5 rounded px-1 transition-all"
                  /> · 
                  <span className={cn('font-bold uppercase', activeTruck?.isJourneyStarted ? 'text-emerald-400' : 'text-slate-500')}>
                    {activeTruck?.isJourneyStarted ? t('journey_active') : t('awaiting_start')}
                  </span>
                </div>
             </div>
          </div>
          <div className="flex gap-3">
            {/* Language Switcher */}
            <div className="flex bg-white/5 border border-white/10 rounded-2xl p-1 scale-90 sm:scale-100 origin-right">
              <button 
                onClick={() => setLang('en')}
                className={cn('px-3 lg:px-4 py-2 rounded-xl text-[10px] font-black transition-all', lang === 'en' ? 'bg-emerald-500 text-black' : 'text-slate-500 hover:text-white')}>
                ENG
              </button>
              <button 
                onClick={() => setLang('pa')}
                className={cn('px-3 lg:px-4 py-2 rounded-xl text-[10px] font-black transition-all', lang === 'pa' ? 'bg-emerald-500 text-black' : 'text-slate-500 hover:text-white')}>
                ਪੰਜਾਬੀ
              </button>
              <button 
                onClick={() => setLang('hi')}
                className={cn('px-3 lg:px-4 py-2 rounded-xl text-[10px] font-black transition-all', lang === 'hi' ? 'bg-emerald-500 text-black' : 'text-slate-500 hover:text-white')}>
                हिन्दी
              </button>
            </div>

            {activeTab === 'map' && activeTruck?.isJourneyStarted && (
              <button onClick={() => setShowReroutePanel(true)}
                className="px-4 lg:px-6 py-2.5 lg:py-3 bg-amber-500 rounded-2xl text-[9px] lg:text-[10px] font-black uppercase text-black hover:bg-amber-400 transition-all flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 lg:w-4 lg:h-4"/> {t('reroute_opts')}
              </button>
            )}
            <div className="p-2.5 lg:p-3 rounded-2xl bg-white/5 border border-white/10 relative cursor-pointer hover:bg-white/10 transition-colors">
              <Bell className="w-4 h-4 lg:w-5 lg:h-5 text-slate-500"/>
              {needsReroute && <span className="absolute top-0 right-0 w-2.5 h-2.5 lg:w-3 lg:h-3 bg-red-500 rounded-full border-2 border-[#0d1117]"/>}
            </div>
          </div>
        </header>

        {/* Freshness reroute alert banner */}
        <AnimatePresence>
          {needsReroute && !showReroutePanel && (
            <motion.div initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}
              className="bg-amber-500/10 border-b border-amber-500/30 px-12 py-4 flex items-center justify-between z-10">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0"/>
                <p className="text-sm font-bold text-amber-300">
                  {t('freshness_dropped')} <strong>{activeTruck?.sensors?.freshness}%</strong> — {t('consider_reroute')}
                </p>
              </div>
              <button onClick={() => { setShowReroutePanel(true); setActiveTab('map'); }}
                className="ml-6 px-5 py-2 bg-amber-500 text-black rounded-xl font-black text-[10px] uppercase shrink-0 hover:bg-amber-400 transition-all">
                {t('alert_action')}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Re-route confirmed toast */}
        <AnimatePresence>
          {rerouteConfirmed && (
            <motion.div initial={{y:80,opacity:0}} animate={{y:0,opacity:1}} exit={{y:80,opacity:0}}
              className="fixed bottom-6 right-6 lg:bottom-10 lg:right-10 z-[150] bg-emerald-500 text-black px-6 lg:px-8 py-4 lg:py-5 rounded-3xl shadow-2xl flex items-center gap-4">
              <CheckCircle2 className="w-5 h-5 lg:w-6 lg:h-6"/>
              <div>
                <p className="font-black text-xs lg:text-sm">{t('truck_rerouted')}</p>
                <p className="text-[9px] lg:text-[10px] font-bold opacity-70">→ {rerouteConfirmed}</p>
              </div>
              <button onClick={() => setRerouteConfirmed(null)} className="ml-2 lg:ml-4 opacity-60 hover:opacity-100"><X className="w-4 h-4 lg:w-5 lg:h-5"/></button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable content */}
        <div className="flex-1 overflow-y-auto p-6 lg:p-12 custom-scrollbar">
          <AnimatePresence mode="wait">

            {/* ── DASHBOARD ── */}
            {activeTab === 'dashboard' && (
              <motion.div key="dash" initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} exit={{opacity:0}} className="space-y-10">

                {/* Controls */}
                <div className="flex gap-4">
                  <button
                    onClick={startJourney}
                    disabled={!!trucks.find(t=>t.id===activeTruckId)?.isJourneyStarted}
                    className={cn(
                      'flex-1 py-4 lg:py-6 font-black rounded-[24px] lg:rounded-[32px] text-base lg:text-lg italic shadow-2xl transition-all',
                      trucks.find(t=>t.id===activeTruckId)?.isJourneyStarted
                        ? 'bg-white/10 text-slate-500 cursor-not-allowed border border-white/10'
                        : 'bg-emerald-500 text-black hover:bg-emerald-400 hover:scale-[1.02]'
                    )}>
                    {trucks.find(t=>t.id===activeTruckId)?.isJourneyStarted ? `✅ ${t('journey_active')}` : `▶  ${t('start_monitoring')}`}
                  </button>
                  <button onClick={resetJourney}
                    className="px-6 lg:px-10 py-4 lg:py-6 bg-white/5 border border-white/10 rounded-[24px] lg:rounded-[32px] text-slate-400 font-black hover:bg-white/10 transition-all shrink-0">
                    <Undo className="w-5 h-5 lg:w-6 lg:h-6"/>
                  </button>
                </div>

                {/* Progress bar + Edit Route button */}
                <div className="bg-[#0d1117] border border-white/5 p-6 lg:p-12 rounded-[32px] lg:rounded-[56px] shadow-2xl">
                  {/* Edit route row */}
                  <div className="flex justify-between items-center mb-6 lg:mb-8">
                    <p className="text-[9px] lg:text-[10px] font-black text-slate-500 uppercase tracking-widest">{t('set_route')}</p>
                    {!activeTruck?.isJourneyStarted && (
                      <button
                        onClick={openRouteSetup}
                        className="flex items-center gap-1.5 lg:gap-2 px-3 lg:px-4 py-2 bg-white/5 border border-white/10 rounded-xl lg:rounded-2xl text-[8px] lg:text-[9px] font-black uppercase text-slate-300 hover:border-emerald-500 hover:text-emerald-400 transition-all">
                        <span className="text-[10px] sm:text-xs">✏️</span> {t('set_route')}
                      </button>
                    )}
                  </div>
                  <div className="relative h-1 bg-white/5 rounded-full">
                    <motion.div className="absolute inset-y-0 left-0 bg-emerald-500 rounded-full"
                      animate={{width:`${activeTruck?.routePct ?? 0}%`}} transition={{duration:1}}/>
                    <motion.div className="absolute z-10 top-0"
                      animate={{left:`${Math.min(activeTruck?.routePct ?? 0, 97)}%`}} transition={{duration:1}}>
                      <div className="w-10 h-10 lg:w-14 lg:h-14 bg-white rounded-xl lg:rounded-3xl flex items-center justify-center
                        shadow-2xl -translate-x-1/2 -translate-y-1/2 relative top-[1px]">
                        <Truck className="w-5 h-5 lg:w-8 lg:h-8 text-black"/>
                      </div>
                    </motion.div>
                  </div>
                  <div className="flex flex-col sm:flex-row justify-between gap-6 sm:gap-8 mt-12 text-[9px] lg:text-[10px] font-black uppercase text-slate-500 tracking-widest relative">
                    <div className="border-l-2 sm:border-l-0 border-white/5 pl-4 sm:pl-0">
                      <p className="text-white text-sm lg:text-base mb-1">{t(activeTruck?.origin ?? '')}</p>
                      {t('origin')} · 0 KM
                    </div>
                    
                    <div className="text-center sm:text-center border-l-2 sm:border-l-0 border-emerald-500/20 pl-4 sm:pl-0 self-start sm:self-center">
                      <p className="text-emerald-500 text-xl lg:text-2xl mb-1">{coveredDist} KM</p>
                      {t('in_route')} · {((activeTruck?.routePct ?? 0)).toFixed(1)}%
                    </div>

                    {activeTruck?.isJourneyStarted && (
                      <div className="sm:absolute top-0 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-full sm:mb-12 bg-white/5 border border-white/10 px-3 lg:px-4 py-1.5 lg:py-2 rounded-xl backdrop-blur-md self-start sm:self-auto">
                         <p className="text-[8px] lg:text-[9px] font-black text-slate-500 uppercase mb-0.5">Estimated Time</p>
                         <p className="text-base lg:text-lg font-black text-white italic">{Math.floor(etaMin/60)}H {etaMin%60}M</p>
                      </div>
                    )}

                    <div className="sm:text-right border-l-2 sm:border-l-0 border-white/5 pl-4 sm:pl-0">
                      <p className="text-white text-sm lg:text-base mb-1">
                        {activeTruck?.isRerouted ? t(activeTruck.reroutedTo ?? '') : t(activeTruck?.destination ?? '')}
                      </p>
                      <div className="flex flex-col sm:items-end">
                        <span className="text-emerald-400 font-bold">{totalDist} KM TOTAL</span>
                        <span className="text-red-400">{leftDist} KM LEFT</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* CRATE MONITORING SYSTEM */}
                <div className="mb-8">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 gap-4">
                    <div className="flex items-center gap-3">
                      <LayoutDashboard className="w-5 h-5 text-emerald-500" />
                      <h2 className="text-xl font-black text-white uppercase tracking-tighter">Crate Monitoring System</h2>
                    </div>
                    <button onClick={addCrate} className="w-full sm:w-auto px-6 py-3 bg-emerald-500 rounded-2xl text-[10px] font-black uppercase text-black hover:bg-emerald-400 transition-all flex items-center justify-center gap-2">
                      <Plus className="w-4 h-4" /> ADD CRATE
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {activeTruck?.crates?.map(crate => (
                      <motion.div 
                        key={crate.id}
                        layout
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={cn(
                          "bg-[#141a1f] border border-white/5 rounded-[24px] lg:rounded-3xl p-5 lg:p-6 transition-all relative overflow-hidden",
                          crate.status === 'spoiled' ? "border-red-500/50" : crate.status === 'degrading' ? "border-amber-500/50" : "hover:border-emerald-500/30"
                        )}
                      >
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <div className="text-[9px] font-black text-slate-500 uppercase mb-1">{crate.id}</div>
                            <select 
                              value={crate.crop}
                              onChange={(e) => updateCrateCrop(crate.id, e.target.value)}
                              className="bg-transparent font-black text-white uppercase text-xs focus:outline-none cursor-pointer hover:text-emerald-500 transition-colors"
                            >
                              {PRODUCE_MASTER.map(p => (
                                <option key={p.id} value={p.name} className="bg-[#141a1f]">{p.icon} {p.name}</option>
                              ))}
                            </select>
                            <input 
                              value={crate.qty}
                              onChange={(e) => updateCrateQty(crate.id, e.target.value)}
                              placeholder="QTY"
                              className="block bg-white/5 border border-white/10 rounded-lg px-2 py-1 mt-1 text-[10px] font-black text-emerald-500 uppercase outline-none focus:border-emerald-500 transition-all w-full"
                            />
                            {crate.sensors.freshness < 70 && (
                              <button 
                                onClick={() => startNegotiation(crate)}
                                className="mt-3 w-full py-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[9px] font-black text-amber-400 uppercase hover:bg-amber-500 hover:text-black transition-all animate-pulse">
                                🤖 Start AI Negotiation
                              </button>
                            )}
                          </div>
                          <button onClick={() => deleteCrate(crate.id)} className="text-slate-500 hover:text-red-500 transition-colors">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-end justify-between mb-4">
                          <div className={cn(
                            "text-3xl font-black",
                            crate.status === 'spoiled' ? "text-red-500" : crate.status === 'degrading' ? "text-amber-500" : "text-emerald-500"
                          )}>
                            {crate.sensors.freshness}%
                          </div>
                          <div className="text-right">
                            <div className="text-[9px] font-black text-slate-500 uppercase">Est. Spoilage</div>
                            <div className="text-xs font-black text-white">{crate.timeToSpoil}</div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 border-t border-white/5 pt-3">
                          <div className="flex items-center gap-1.5">
                            <Thermometer className="w-3 h-3 text-slate-500" />
                            <span className="text-[10px] font-black text-slate-300">{crate.sensors.temp}°C</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Droplets className="w-3 h-3 text-slate-500" />
                            <span className="text-[10px] font-black text-slate-300">{crate.sensors.humidity}%</span>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </div>

                {/* Sensor cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 lg:gap-8">
                  {[
                    {l:t('int_temp'),     v:`${activeTruck?.sensors?.temp ?? 4.2}°C`,  c:'text-blue-400',   bc:'border-blue-500'  },
                    {l:t('humidity'),      v:`${activeTruck?.sensors?.humidity ?? 72}%`, c:'text-emerald-400',bc:'border-emerald-500'},
                    {l:t('quality_score'), v:`${activeTruck?.sensors?.freshness ?? 100}/100`,
                      c:(activeTruck?.sensors?.freshness ?? 100) < 80 ? 'text-amber-400' : 'text-purple-400',
                      bc:(activeTruck?.sensors?.freshness ?? 100) < 80 ? 'border-amber-500' : 'border-purple-500'},
                  ].map((s,i) => (
                    <div key={i} className={cn('bg-[#141a1f] p-6 lg:p-10 rounded-[32px] lg:rounded-[48px] border-b-4', s.bc)}>
                      <p className="text-[9px] lg:text-[10px] font-black text-slate-500 uppercase tracking-widest mb-3 lg:mb-4">{s.l}</p>
                      <h3 className={cn('text-3xl lg:text-5xl font-black italic', s.c)}>{s.v}</h3>
                    </div>
                  ))}
                </div>

                {/* Chart */}
                {(activeTruck?.history?.length ?? 0) > 1 && (
                  <div className="bg-[#0d1117] border border-white/5 p-10 rounded-[48px]">
                    <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest mb-6">{t('timeline')}</p>
                    <div className="h-40">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={activeTruck.history}>
                          <defs>
                            <linearGradient id="fg" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%"  stopColor="#10b981" stopOpacity={0.4}/>
                              <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <Area type="monotone" dataKey="freshness" stroke="#10b981" fill="url(#fg)" strokeWidth={3} dot={false}/>
                          <Tooltip contentStyle={{backgroundColor:'#161b22',border:'1px solid #30363d',borderRadius:16,fontSize:11}}/>
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                )}

              </motion.div>
            )}

            {/* ── LIVE MAP ── */}
            {activeTab === 'map' && (
              <motion.div key="map" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                className="flex flex-col gap-6">

                <div className="rounded-[24px] lg:rounded-[32px] overflow-hidden border border-white/10 relative shadow-2xl h-[450px] lg:h-[560px]">
                  {/* OSM tile map - explicit pixel height forces tile loading */}
                  <Map
                    provider={(x,y,z) => {
                      const s = ['a','b','c'][Math.abs(x+y) % 3];
                      return `https://${s}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
                    }}
                    center={truckPos}
                    zoom={8}
                    attribution={false}
                    dprs={[1,2]}
                  >
                    {/* ── Route polyline: 30 interpolated dots origin→destination ── */}
                    {(() => {
                      const destKey = activeTruck?.isRerouted
                        ? (activeTruck.reroutedTo ?? activeTruck?.destination ?? '')
                        : (activeTruck?.destination ?? '');
                      const originKey = activeTruck?.origin ?? 'Ludhiana Mandi';
                      const s = COORDS[originKey]  ?? COORDS['Ludhiana Mandi'];
                      const e = COORDS[destKey]     ?? COORDS['Azadpur Mandi, Delhi'];
                      const pct = (activeTruck?.routePct ?? 0) / 100;
                      const N = 32;
                      return Array.from({length: N}, (_, i) => {
                        const t = i / (N - 1);
                        const pt: [number,number] = [s[0]+(e[0]-s[0])*t, s[1]+(e[1]-s[1])*t];
                        const passed = t <= pct;
                        return (
                          <Overlay key={`rp-${i}`} anchor={pt} offset={[5,5]}>
                            <div style={{
                              width: i === 0 || i === N-1 ? 12 : 8,
                              height: i === 0 || i === N-1 ? 12 : 8,
                              borderRadius: '50%',
                              background: passed ? '#10b981' : 'rgba(255,255,255,0.25)',
                              border: `2px solid ${passed ? '#10b981' : 'rgba(255,255,255,0.15)'}`,
                              boxShadow: passed ? '0 0 6px #10b981' : 'none',
                              transition: 'all 0.6s ease',
                            }}/>
                          </Overlay>
                        );
                      });
                    })()}

                    {/* Origin pin */}
                    <Marker anchor={COORDS[activeTruck?.origin ?? 'Ludhiana Mandi']} color="#6b7280" width={36}/>
                    {/* Destination pin — updates on reroute */}
                    <Marker
                      anchor={COORDS[activeTruck?.isRerouted
                        ? (activeTruck.reroutedTo ?? activeTruck.destination)
                        : (activeTruck?.destination ?? 'Azadpur Mandi, Delhi')
                      ]}
                      color={activeTruck?.isRerouted ? '#f59e0b' : '#10b981'}
                      width={44}
                    />
                    {/* Buyer waypoint pins when reroute panel is open */}
                    {showReroutePanel && availableBuyers.map(b => (
                      <Marker key={b.id} anchor={COORDS[b.location]} color="#f59e0b" width={28}/>
                    ))}
                    {/* Animated truck — moves along the route */}
                    <Overlay anchor={truckPos} offset={[22, 22]}>
                      <motion.div
                        className="bg-white p-2 rounded-2xl shadow-2xl border-2 border-emerald-500 flex items-center justify-center"
                        style={{zIndex:100}}
                        animate={{scale:[1,1.12,1]}}
                        transition={{repeat:Infinity, duration:1.6, ease:'easeInOut'}}>
                        <Truck className="w-8 h-8 text-black"/>
                      </motion.div>
                    </Overlay>
                  </Map>

                  {/* Live info panel (top-left) */}
                  <div className="absolute top-4 lg:top-6 left-4 lg:left-6 bg-black/90 backdrop-blur-xl p-4 lg:p-6 rounded-2xl lg:rounded-3xl border border-white/10 shadow-2xl min-w-[170px] lg:min-w-[210px]">
                    <p className="text-[8px] lg:text-[9px] font-black text-emerald-400 uppercase tracking-[2px] lg:tracking-[3px] mb-1">{t('live_feed')}</p>
                    <p className="text-base lg:text-lg font-black text-white italic mb-2 lg:mb-3">{activeTruckId}</p>
                    <div className="space-y-1.5 lg:space-y-2 border-t border-white/10 pt-2 lg:pt-3">
                      {[
                        {l:t('freshness'), v:`${activeTruck?.sensors?.freshness ?? 0}%`,
                          c:(activeTruck?.sensors?.freshness ?? 0) < 60 ? 'text-red-400' : (activeTruck?.sensors?.freshness ?? 0) < 80 ? 'text-amber-400':'text-emerald-400'},
                        {l:t('temp'),     v:`${activeTruck?.sensors?.temp ?? 0}°C`, c:'text-white'},
                        {l:t('progress'), v:`${((activeTruck?.routePct ?? 0) || 0).toFixed(1)}%`, c:'text-white'},
                        {l:t('status'),   v: activeTruck?.isJourneyStarted 
                          ? (activeTruck.isRerouted ? t('rerouted_to') : (lang === 'pa' ? 'ਯਾਤਰਾ ਵਿੱਚ' : lang === 'hi' ? 'मार्ग में' : 'In Transit')) 
                          : (lang === 'pa' ? 'ਬੰਦ ਹੈ' : lang === 'hi' ? 'रुका हुआ' : 'Idle'),
                          c: activeTruck?.isJourneyStarted ? 'text-emerald-400':'text-slate-500'},
                      ].map((r,i) => (
                        <div key={i} className="flex justify-between text-[9px] lg:text-[11px] font-black">
                          <span className="text-slate-500 uppercase">{r.l}</span>
                          <span className={r.c}>{r.v}</span>
                        </div>
                      ))}
                    </div>
                    {/* Mini freshness bar */}
                    <div className="mt-2 lg:mt-3 h-1 bg-white/10 rounded-full overflow-hidden">
                      <motion.div
                        className={cn('h-full rounded-full', (activeTruck?.sensors?.freshness ?? 0) < 60 ? 'bg-red-500' : (activeTruck?.sensors?.freshness ?? 0) < 80 ? 'bg-amber-500' : 'bg-emerald-500')}
                        animate={{width:`${activeTruck?.sensors?.freshness ?? 0}%`}}
                        transition={{duration:0.8}}
                      />
                    </div>
                  </div>

                  {/* Destination badge (bottom-right) */}
                  <div className={cn('absolute bottom-4 lg:bottom-6 right-4 lg:right-6 px-4 lg:px-6 py-3 lg:py-4 rounded-2xl lg:rounded-3xl shadow-2xl text-black', activeTruck?.isRerouted ? 'bg-amber-400' : 'bg-emerald-500')}>
                    <p className="text-[8px] lg:text-[9px] font-black uppercase tracking-widest mb-0.5 lg:mb-1">
                      {activeTruck?.isRerouted ? `↪ ${t('rerouted_to')}` : `📍 ${t('destination')}`}
                    </p>
                    <p className="text-[11px] lg:text-sm font-black">
                      {activeTruck?.isRerouted ? t(activeTruck.reroutedTo ?? '') : t(activeTruck?.destination ?? '')}
                    </p>
                  </div>

                  {/* Low freshness warning badge on map */}
                  {(activeTruck?.sensors?.freshness ?? 100) < 60 && activeTruck?.isJourneyStarted && (
                    <div className="absolute top-4 lg:top-6 right-4 lg:right-6 bg-red-500 text-white px-4 lg:px-5 py-2 lg:py-3 rounded-xl lg:rounded-2xl shadow-2xl flex items-center gap-2 animate-pulse">
                      <AlertTriangle className="w-3.5 h-3.5 lg:w-4 lg:h-4"/>
                      <span className="text-[9px] lg:text-[11px] font-black uppercase">{t('critical_freshness')}</span>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── REROUTE SIDE PANEL ── */}
        <AnimatePresence>
          {showReroutePanel && (
            <>
              <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                onClick={() => setShowReroutePanel(false)}
                className="absolute inset-0 bg-black/60 backdrop-blur-sm z-30"/>

              <motion.div initial={{x:'100%'}} animate={{x:0}} exit={{x:'100%'}}
                transition={{type:'spring',damping:28,stiffness:250}}
                className="absolute right-0 top-0 bottom-0 w-full max-w-[440px] bg-[#0d1117] border-l border-white/10 z-40 flex flex-col shadow-2xl">

                {/* Panel header */}
                <div className="p-6 lg:p-8 border-b border-white/5 flex flex-col gap-5 lg:gap-6 shrink-0">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[9px] font-black text-amber-400 uppercase tracking-widest mb-1">{t('smart_reroute')} ({availableBuyers.length} {lang === 'pa' ? 'ਵਿਕਲਪ' : 'Options'})</p>
                      <h3 className="text-xl lg:text-2xl font-black text-white italic">{t('nearby_buyers')}</h3>
                    </div>
                    <button onClick={() => setShowReroutePanel(false)}
                      className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white">
                      <X className="w-5 h-5"/>
                    </button>
                  </div>

                  {/* Global Target Price Input */}
                  <div className="bg-white/5 border border-white/10 rounded-[24px] lg:rounded-[32px] p-4 lg:p-6 flex items-center justify-between gap-4">
                     <div className="flex-1">
                        <p className="text-[8px] lg:text-[9px] font-black text-slate-500 uppercase mb-1.5 lg:mb-2">My Target Price (₹/kg)</p>
                        <input 
                          type="number"
                          value={globalTargetPrice}
                          onChange={(e) => setGlobalTargetPrice(parseInt(e.target.value) || 0)}
                          className="w-full bg-transparent border-none outline-none text-xl lg:text-2xl font-black text-emerald-400 italic"
                        />
                     </div>
                     <button 
                       onClick={handleGlobalBargain}
                       disabled={availableBuyers.length === 0}
                       className="px-4 lg:px-6 py-3 lg:py-4 bg-emerald-500 text-black rounded-xl lg:rounded-2xl text-[9px] lg:text-[11px] font-black uppercase hover:bg-emerald-400 transition-all shadow-[0_0_30px_rgba(16,185,129,0.2)]">
                       Bargain
                     </button>
                  </div>
                </div>

                {/* Buyer list */}
                <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
                  {availableBuyers.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-slate-600 text-center p-8">
                      <AlertTriangle className="w-12 h-12 mb-4"/>
                      <p className="font-black uppercase text-sm">No buyers available</p>
                      <p className="text-xs mt-2">Freshness too low for current buyer requirements.</p>
                    </div>
                  ) : availableBuyers.map((b, idx) => (
                    <motion.div key={b.id}
                      initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:idx*0.06}}
                      className={cn(
                        'bg-white/5 border rounded-[32px] p-6 transition-all group',
                        idx === 0 ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-white/5 hover:border-white/10'
                      )}>
                      {idx === 0 && (
                        <p className="text-[9px] font-black text-emerald-400 uppercase tracking-widest mb-3">⭐ {t('best_offer')}</p>
                      )}
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-4">
                          <span className="text-3xl">{b.icon}</span>
                          <div>
                            <p className="text-base font-black text-white">{t(b.name)}</p>
                            <p className={cn('text-[10px] font-bold uppercase', typeColor(b.type))}>{typeLabel(b.type, lang)}</p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-[10px] text-slate-500 font-bold uppercase">
                              <span>📍 {b.distanceKm}km</span>
                              <span>⏱ {b.etaMin}m</span>
                              <span>📞 <span className="text-emerald-500 font-black">{b.phone}</span></span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-[10px] text-slate-500 font-bold uppercase mb-1">Market Rate</p>
                          <p className={cn('text-2xl font-black italic', buyerNegs[b.id]?.result === 'accepted' ? 'text-emerald-400' : 'text-slate-300')}>₹{b.offerPrice}</p>
                          <p className="text-[9px] text-slate-500 font-bold">/kg</p>
                        </div>
                      </div>

                      {/* Negotiation Status Display */}
                      {buyerNegs[b.id] && (
                        <div className="mt-6 p-4 bg-black/30 rounded-2xl border border-white/5">
                           {buyerNegs[b.id].isBargaining ? (
                             <div className="flex items-center gap-3">
                               <div className="w-3 h-3 bg-amber-400 rounded-full animate-ping" />
                               <p className="text-[10px] font-black text-amber-400 uppercase">AI: Negotiating with {b.name}...</p>
                             </div>
                           ) : buyerNegs[b.id].result && (
                             <motion.div initial={{opacity:0, y:5}} animate={{opacity:1, y:0}}>
                                {buyerNegs[b.id].result === 'accepted' && (
                                  <p className="text-[10px] font-black text-emerald-400 uppercase">✅ AI: Deal Accepted @ ₹{globalTargetPrice}/kg</p>
                                )}
                                {buyerNegs[b.id].result === 'counter' && (
                                  <p className="text-[10px] font-black text-amber-400 uppercase">
                                    ⚠️ AI: Counter-Offer ₹{buyerNegs[b.id].counterPrice}/kg (Best Rate)
                                  </p>
                                )}
                                {buyerNegs[b.id].result === 'rejected' && (
                                  <p className="text-[10px] font-black text-red-400 uppercase">❌ AI: Deal Rejected by Buyer</p>
                                )}
                             </motion.div>
                           )}
                        </div>
                      )}

                      <button onClick={() => rerouteTo(b)}
                        disabled={buyerNegs[b.id]?.result === 'rejected'}
                        className={cn(
                          'mt-5 w-full py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all',
                          idx === 0 && (buyerNegs[b.id]?.result !== 'rejected')
                            ? 'bg-emerald-500 text-black hover:bg-emerald-400'
                            : 'bg-white/5 border border-white/10 text-white hover:bg-white/10 disabled:opacity-30'
                        )}>
                        → {t('reroute_here')}
                      </button>
                    </motion.div>
                  ))}
                </div>

                <div className="p-6 border-t border-white/5">
                  <p className="text-[9px] text-center text-slate-600 font-bold uppercase tracking-widest">
                    Buyer prices update based on live freshness · HarvestGuard AI v3
                  </p>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* ── ROUTE SETUP MODAL ── */}
        <AnimatePresence>
          {showRouteSetup && (
            <>
              <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                onClick={() => setShowRouteSetup(false)}
                className="absolute inset-0 bg-black/80 backdrop-blur-md z-40"/>
              <motion.div
                initial={{scale:0.92, opacity:0, y:20}}
                animate={{scale:1, opacity:1, y:0}}
                exit={{scale:0.92, opacity:0, y:20}}
                transition={{type:'spring', damping:24, stiffness:280}}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-xl bg-[#0d1117] border border-white/10 rounded-[32px] lg:rounded-[56px] z-50 p-8 lg:p-12 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
                {/* Header */}
                <div className="flex justify-between items-center mb-8 lg:mb-10">
                  <div>
                    <p className="text-[9px] lg:text-[10px] font-black text-emerald-400 uppercase tracking-[2px] lg:tracking-[3px] mb-1">{t('fleet_admin')}</p>
                    <h3 className="text-2xl lg:text-3xl font-black text-white italic tracking-tighter">{t('set_route')}</h3>
                    <p className="text-[10px] lg:text-xs text-slate-500 mt-1">{activeTruckId}</p>
                  </div>
                  <button onClick={() => setShowRouteSetup(false)}
                    className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white transition-colors">
                    <X className="w-5 h-5"/>
                  </button>
                </div>

                <div className="space-y-6">
                  {/* Origin selector */}
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-3">
                      📍 {t('origin')} — Loading Point
                    </label>
                    <select
                      value={routeDraft.origin}
                      onChange={e => setRouteDraft(d => ({...d, origin: e.target.value}))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-4 text-white text-sm font-bold focus:outline-none focus:border-emerald-500 transition-all appearance-none"
                      style={{backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='%2310b981' viewBox='0 0 24 24'%3E%3Cpath d='M7 10l5 5 5-5z'/%3E%3C/svg%3E")`, backgroundRepeat:'no-repeat', backgroundPosition:'right 16px center', backgroundSize:20}}>
                      <option value="" disabled className="bg-[#0d1117]">{t('select_origin')}</option>
                      {Object.keys(COORDS).map(loc => (
                        <option key={loc} value={loc} className="bg-[#0d1117]">{t(loc)}</option>
                      ))}
                    </select>
                  </div>

                  {/* Arrow */}
                  <div className="flex items-center gap-3 px-2">
                    <div className="flex-1 h-px bg-white/10"/>
                    <span className="text-emerald-400 font-black text-lg">↓</span>
                    <div className="flex-1 h-px bg-white/10"/>
                  </div>

                  {/* Destination selector */}
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-3">
                      🏁 {t('destination')} — Delivery Point
                    </label>
                    <select
                      value={routeDraft.destination}
                      onChange={e => setRouteDraft(d => ({...d, destination: e.target.value}))}
                      className="w-full bg-white/5 border border-white/10 rounded-2xl px-5 py-4 text-white text-sm font-bold focus:outline-none focus:border-emerald-500 transition-all appearance-none"
                      style={{backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='%2310b981' viewBox='0 0 24 24'%3E%3Cpath d='M7 10l5 5 5-5z'/%3E%3C/svg%3E")`, backgroundRepeat:'no-repeat', backgroundPosition:'right 16px center', backgroundSize:20}}>
                      <option value="" disabled className="bg-[#0d1117]">{t('select_dest')}</option>
                      {Object.keys(COORDS).filter(loc => loc !== routeDraft.origin).map(loc => (
                        <option key={loc} value={loc} className="bg-[#0d1117]">{t(loc)}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Preview */}
                {routeDraft.origin && routeDraft.destination && (
                  <motion.div initial={{opacity:0, y:8}} animate={{opacity:1, y:0}}
                    className="mt-8 p-5 bg-emerald-500/10 border border-emerald-500/30 rounded-3xl flex items-center justify-between">
                    <div>
                      <p className="text-[9px] font-black text-emerald-400 uppercase tracking-widest mb-1">{t('route_preview')}</p>
                      <p className="text-sm font-black text-white">{t(routeDraft.origin)} → {t(routeDraft.destination)}</p>
                    </div>
                    <Truck className="w-6 h-6 text-emerald-400"/>
                  </motion.div>
                )}

                {/* Apply button */}
                <button
                  onClick={applyRoute}
                  disabled={!routeDraft.origin || !routeDraft.destination || routeDraft.origin === routeDraft.destination}
                  className={cn(
                    'mt-8 w-full py-5 rounded-3xl font-black text-sm uppercase tracking-widest transition-all',
                    routeDraft.origin && routeDraft.destination && routeDraft.origin !== routeDraft.destination
                      ? 'bg-emerald-500 text-black hover:bg-emerald-400 hover:scale-[1.02] shadow-xl'
                      : 'bg-white/5 text-slate-600 cursor-not-allowed border border-white/5'
                  )}>
                  ✅ {t('apply_route')} {activeTruckId}
                </button>

                <p className="text-[9px] text-center text-slate-600 font-bold uppercase tracking-widest mt-6">
                  {t('reset_warning')} · HarvestGuard AI
                </p>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* ── CARGO PICKER ── */}
        <AnimatePresence>
          {showCargoPicker && (
            <>
              <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
                onClick={() => setShowCargoPicker(false)}
                className="absolute inset-0 bg-black/80 backdrop-blur-md z-40"/>
              <motion.div initial={{scale:0.9,opacity:0}} animate={{scale:1,opacity:1}} exit={{scale:0.9,opacity:0}}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] max-w-2xl
                  bg-[#0d1117] border border-white/10 rounded-[32px] lg:rounded-[64px] z-50 p-8 lg:p-12 shadow-2xl max-h-[90vh] overflow-y-auto custom-scrollbar">
                <div className="flex justify-between items-center mb-8 lg:mb-10">
                  <h3 className="text-2xl lg:text-3xl font-black text-white italic tracking-tighter">SELECT CROP</h3>
                  <button onClick={() => setShowCargoPicker(false)}
                    className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 hover:text-white transition-colors">
                    <X className="w-5 h-5"/>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 lg:gap-6">
                  {PRODUCE_MASTER.map(item => (
                    <button key={item.id} onClick={() => addCrop(item)}
                      className="bg-white/5 p-6 rounded-[32px] border border-transparent
                        hover:border-emerald-500/40 hover:bg-emerald-500/5 transition-all text-center">
                      <div className="text-5xl mb-3">{item.icon}</div>
                      <p className="text-[10px] font-black text-white uppercase">{t(item.name)}</p>
                      <p className="text-[9px] text-slate-500 mt-1">₹{item.pricePerKg}/kg</p>
                    </button>
                  ))}
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </main>

      {/* ── GLOBAL CRITICAL ALERT OVERLAY ── */}
      <AnimatePresence>
        {criticalAlert && (
          <>
            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              className="fixed inset-0 bg-black/80 backdrop-blur-md z-[100]"
              onClick={dismissAlert}/>
            <motion.div initial={{scale:0.8, opacity:0, y:40}} animate={{scale:1, opacity:1, y:0}} exit={{scale:0.8, opacity:0, y:40}}
              className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[110] w-[90%] max-w-lg">
              <div className="bg-[#0d1117] border-2 border-red-500 rounded-[32px] lg:rounded-[56px] p-8 lg:p-12 shadow-[0_0_100px_rgba(239,68,68,0.4)] text-center max-h-[95vh] overflow-y-auto custom-scrollbar">
                <motion.div animate={{scale:[1,1.15,1]}} transition={{repeat:Infinity, duration:1.2}}
                  className="w-24 h-24 bg-red-500/20 rounded-full flex items-center justify-center mx-auto mb-8 border-2 border-red-500">
                  <AlertTriangle className="w-12 h-12 text-red-500" />
                </motion.div>
                <p className="text-[11px] font-black text-red-500 uppercase tracking-[4px] mb-3">🚨 {t('critical_alert')}</p>
                <h3 className="text-4xl font-black text-white italic tracking-tighter mb-4">
                  {lang === 'pa' ? 'ਤਾਜ਼ਗੀ ' : lang === 'hi' ? 'ताजगी ' : 'FRESHNESS AT'} <span className="text-red-500">{activeTruck?.sensors?.freshness}%</span>
                </h3>
                <p className="text-slate-400 text-sm font-medium mb-10 leading-relaxed px-4">
                  {lang === 'pa' 
                    ? 'ਫਸਲ ਖਰਾਬ ਹੋਣ ਦਾ ਖਤਰਾ ਹੈ! ਲਾਭ ਨੂੰ ਬਚਾਉਣ ਲਈ ਹੁਣੇ ਨੇੜਲੇ ਖਰੀਦਦਾਰ ਨੂੰ ਰੂਟ ਬਦਲੋ।' 
                    : lang === 'hi'
                    ? 'फसल खराब होने का खतरा है! लाभ बचाने के लिए अभी नजदीकी खरीदार के लिए रूट बदलें।'
                    : 'Cargo quality is decaying rapidly. Immediate intervention required to protect your revenue.'}
                </p>
                <div className="flex flex-col gap-4">
                  <button onClick={() => { dismissAlert(); setActiveTab('map'); setShowReroutePanel(true); }}
                    className="w-full py-5 bg-red-500 text-white font-black rounded-3xl text-sm uppercase tracking-widest transition-all shadow-xl hover:bg-red-400">
                    🚀 {t('reroute_now')}
                  </button>
                  <button onClick={dismissAlert}
                    className="w-full py-4 bg-white/5 border border-white/10 text-slate-500 font-black rounded-3xl text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all">
                    {t('dismiss')}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── AI NEGOTIATION HUB OVERLAY ── */}
      <AnimatePresence>
        {isNegotiating && (
          <>
            <motion.div initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
              className="fixed inset-0 bg-[#0a0c10]/95 backdrop-blur-xl z-[200] overflow-hidden p-8 flex items-center justify-center">
              
              <motion.div initial={{scale:0.9, opacity:0}} animate={{scale:1, opacity:1}}
                className="w-[95%] lg:w-full max-w-4xl bg-[#0d1117] border border-white/10 rounded-[32px] lg:rounded-[56px] overflow-hidden flex flex-col h-[90vh] lg:h-[80vh] shadow-[0_0_100px_rgba(16,185,129,0.15)] focus:outline-none">
                
                {/* Neg Header */}
                <div className="p-6 lg:p-10 border-b border-white/5 flex flex-col sm:flex-row items-start sm:items-center justify-between shrink-0 gap-6">
                   <div className="flex items-center gap-4 lg:gap-6">
                      <div className="w-12 h-12 lg:w-16 lg:h-16 bg-emerald-500/10 rounded-2xl lg:rounded-3xl flex items-center justify-center border-2 border-emerald-500 relative shrink-0">
                         <Cpu className="w-6 h-6 lg:w-8 lg:h-8 text-emerald-500" />
                         <motion.div animate={{scale:[1,1.5,1], opacity:[0.5,0,0.5]}} transition={{repeat:Infinity, duration:2}}
                            className="absolute inset-0 bg-emerald-500 rounded-2xl lg:rounded-3xl" />
                      </div>
                      <div>
                         <p className="text-[8px] lg:text-[10px] font-black text-emerald-500 uppercase tracking-[2px] lg:tracking-[4px] mb-1">HarvestGuard AI Intelligence</p>
                         <h3 className="text-xl lg:text-3xl font-black text-white italic leading-tight">Negotiation Hub: {activeNegCrate?.id}</h3>
                      </div>
                   </div>
                   <div className="text-left sm:text-right w-full sm:w-auto border-t sm:border-t-0 border-white/5 pt-4 sm:pt-0">
                      <p className="text-[9px] lg:text-[10px] font-black text-slate-500 uppercase tracking-widest mb-1">Current Status</p>
                      <div className="flex items-center sm:justify-end gap-3">
                         <span className={cn('w-2.5 h-2.5 lg:w-3 lg:h-3 rounded-full animate-pulse', negStatus === 'completed' ? 'bg-emerald-500' : 'bg-amber-400')} />
                         <p className="text-xs lg:text-sm font-black text-white uppercase">{negStatus}</p>
                      </div>
                   </div>
                </div>

                {/* Interaction Log */}
                <div className="flex-1 overflow-y-auto p-6 lg:p-10 space-y-4 lg:space-y-6 custom-scrollbar bg-black/20">
                   {negLogs.map((log, i) => (
                      <motion.div initial={{x:-20, opacity:0}} animate={{x:0, opacity:1}} key={i}
                        className={cn('flex flex-col max-w-[90%] lg:max-w-[80%]', log.from.includes('AI') ? 'ml-auto items-end' : 'items-start')}>
                        <p className={cn('p-3 lg:p-4 rounded-2xl lg:rounded-3xl text-xs lg:text-sm font-bold leading-relaxed border',
                          log.from === 'System' ? 'bg-white/5 border-white/10 text-slate-400 italic' :
                          log.from.includes('AI') ? 'bg-emerald-500 text-black border-emerald-400' : 
                          'bg-white/5 border-white/10 text-white')}>
                          {log.msg}
                        </p>
                        <p className="text-[8px] lg:text-[9px] font-black text-slate-500 uppercase mt-1.5 lg:mt-2 tracking-widest px-2">{log.from}</p>
                      </motion.div>
                   ))}
                   {negStatus !== 'completed' && (
                      <div className="flex items-center gap-2 px-2">
                         <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-bounce" />
                         <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-bounce [animation-delay:0.2s]" />
                         <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-bounce [animation-delay:0.4s]" />
                      </div>
                   )}
                </div>

                {/* Footer UI */}
                <div className="p-6 lg:p-10 border-t border-white/5 bg-white/5 flex flex-col sm:flex-row items-center justify-between shrink-0 gap-6">
                   <div className="flex gap-8 lg:gap-12 w-full sm:w-auto justify-between sm:justify-start">
                      <div>
                         <p className="text-[9px] lg:text-[10px] font-black text-slate-500 uppercase mb-1.5 lg:mb-2">Target Price</p>
                         <p className="text-2xl lg:text-3xl font-black text-white italic">₹{finalPrice || '--'}<span className="text-xs lg:text-sm text-slate-500">/kg</span></p>
                      </div>
                      <div className="text-right sm:text-left">
                         <p className="text-[9px] lg:text-[10px] font-black text-slate-500 uppercase mb-1.5 lg:mb-2">Estimated Saving</p>
                         <p className="text-2xl lg:text-3xl font-black text-emerald-500 italic">₹{finalPrice ? Math.round(finalPrice * 0.2 * 40) : '--'}</p>
                      </div>
                   </div>
                   <div className="flex gap-3 lg:gap-4 w-full sm:w-auto">
                      {negStatus === 'completed' ? (
                        <button onClick={closeNegotiation}
                           className="flex-1 sm:flex-none px-6 lg:px-10 py-4 lg:py-5 bg-emerald-500 text-black font-black rounded-2xl lg:rounded-3xl text-[10px] lg:text-[11px] uppercase tracking-widest hover:scale-105 transition-all shadow-[0_0_40px_rgba(16,185,129,0.3)]">
                           Confirm
                        </button>
                      ) : (
                        <button onClick={closeNegotiation}
                           className="flex-1 sm:flex-none px-6 lg:px-8 py-4 bg-white/5 border border-white/10 text-slate-400 font-black rounded-2xl lg:rounded-3xl text-[10px] uppercase tracking-widest hover:bg-white/10 transition-all">
                           Cancel
                        </button>
                      )}
                   </div>
                </div>
              </motion.div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
