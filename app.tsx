/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Truck, 
  Thermometer, 
  Droplets, 
  Activity, 
  AlertTriangle, 
  Search, 
  MapPin, 
  Navigation, 
  MessageSquare, 
  CheckCircle2, 
  History,
  Store,
  ArrowRight,
  RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { GoogleGenAI } from "@google/genai";
import Markdown from 'react-markdown';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Utility for tailwind classes
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Initialize Gemini
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

interface Buyer {
  id: string;
  name: string;
  type: 'FPO' | 'RETAIL' | 'WHOLESALE';
  distance: string;
  contact: string;
  note: string;
  outcome: 'offer' | 'reject';
  rejectReason?: string;
  url?: string | null;
  prices?: {
    spinach: number;
    broccoli: number;
    total: number;
  };
}

interface Message {
  role: 'ai' | 'buyer' | 'system';
  text: string;
}

export default function App() {
  // State
  const [fromLocation, setFromLocation] = useState('Ludhiana Mandi');
  const [toLocation, setToLocation] = useState('Chandigarh Hub');
  const [isJourneyStarted, setIsJourneyStarted] = useState(false);
  const [routePct, setRoutePct] = useState(0);
  const [isDanger, setIsDanger] = useState(false);
  const [sensors, setSensors] = useState({
    temp: 4.2,
    humidity: 72,
    freshness: 94
  });
  const [veggies, setVeggies] = useState([
    { name: 'Tomatoes', score: 96, qty: '320 kg', icon: '🍅' },
    { name: 'Spinach', score: 91, qty: '180 kg', icon: '🥬' },
    { name: 'Onions', score: 98, qty: '450 kg', icon: '🧅' },
    { name: 'Broccoli', score: 89, qty: '120 kg', icon: '🥦' }
  ]);
  const [isSearching, setIsSearching] = useState(false);
  const [buyers, setBuyers] = useState<Buyer[]>([]);
  const [negotiations, setNegotiations] = useState<{ [key: string]: Message[] }>({});
  const [negoStatus, setNegoStatus] = useState<{ [key: string]: 'idle' | 'negotiating' | 'offered' | 'rejected' | 'confirmed' }>({});
  const [confirmedDeal, setConfirmedDeal] = useState<Buyer | null>(null);

  // WebSocket for real-time data
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    ws.current = new WebSocket('ws://localhost:3001/ws/TRUCK-042');

    ws.current.onopen = () => {
      console.log('Connected to HarvestGuard backend');
    };

    ws.current.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      console.log('WS message:', msg);

      if (msg.type === 'sensor_update') {
        setSensors({
          temp: msg.data.temperature,
          humidity: msg.data.humidity,
          freshness: msg.data.freshness
        });
        // Update veggies based on freshness (simulate spoilage)
        setVeggies(prev => prev.map(v => ({
          ...v,
          score: Math.max(10, v.score - (100 - msg.data.freshness) * 0.5)
        })));
      }

      if (msg.type === 'alert') {
        setIsDanger(true);
        // Automatically find buyers on alert
        findBuyers();
      }

      if (msg.type === 'negotiation_result') {
        setBuyers(msg.buyers);
        const initialStatus: any = {};
        msg.buyers.forEach((b: any) => initialStatus[b.id] = 'idle');
        setNegoStatus(initialStatus);
        // Set negotiations if available
        if (msg.fallback_vendors) {
          // Handle fallback
        }
      }

      if (msg.type === 'deal_confirmed') {
        setConfirmedDeal(msg);
      }
    };

    ws.current.onerror = (error) => {
      console.error('WS error:', error);
    };

    return () => {
      ws.current?.close();
    };
  }, []);

  // Simulation Logic
  useEffect(() => {
    if (isJourneyStarted && !isDanger && routePct < 100) {
      const id = setInterval(() => {
        setRoutePct(prev => {
          if (prev >= 100) {
            clearInterval(id);
            return 100;
          }
          return prev + 0.2;
        });
      }, 300);
      return () => clearInterval(id);
    }
  }, [isJourneyStarted, isDanger]);

  const startJourney = () => {
    setIsJourneyStarted(true);
  };

  const triggerSpike = () => {
    setIsDanger(true);
    let step = 0;
    
    // Randomly select 1 or 2 veggies to be heavily affected
    const affectedIndices = new Set<number>();
    const numAffected = Math.floor(Math.random() * 2) + 1;
    while (affectedIndices.size < numAffected) {
      affectedIndices.add(Math.floor(Math.random() * veggies.length));
    }

    const interval = setInterval(() => {
      step++;
      setSensors(prev => ({
        temp: parseFloat((4.2 + step * 1.5).toFixed(1)),
        humidity: Math.max(72 - step * 2.2, 30),
        freshness: Math.max(94 - step * 6, 20)
      }));
      setVeggies(prev => prev.map((v, i) => {
        if (affectedIndices.has(i)) {
          // Heavy spoilage for selected veggies
          return { ...v, score: Math.max(v.score - (5 + Math.random() * 5), 5) };
        }
        // Minor spoilage for others
        return { ...v, score: Math.max(v.score - (0.5 + Math.random() * 1.5), 10) };
      }));

      if (step >= 10) {
        clearInterval(interval);
        // Automatically find buyers after risk is detected
        setTimeout(() => findBuyers(), 500);
      }
    }, 400);
  };

  const resetAll = () => {
    setIsJourneyStarted(false);
    setRoutePct(0);
    setIsDanger(false);
    setSensors({ temp: 4.2, humidity: 72, freshness: 94 });
    setVeggies([
      { name: 'Tomatoes', score: 96, qty: '320 kg', icon: '🍅' },
      { name: 'Spinach', score: 91, qty: '180 kg', icon: '🥬' },
      { name: 'Onions', score: 98, qty: '450 kg', icon: '🧅' },
      { name: 'Broccoli', score: 89, qty: '120 kg', icon: '🥦' }
    ]);
    setBuyers([]);
    setNegotiations({});
    setNegoStatus({});
    setConfirmedDeal(null);
    setIsSearching(false);
  };

  const [currentArea, setCurrentArea] = useState<string | null>(null);

  // AI Logic - Fetching Buyers
  const findBuyers = async () => {
    setIsSearching(true);
    try {
      const dist = totalDistance || 150;
      const currentKm = (routePct / 100 * dist).toFixed(1);
      
      const buyerCount = Math.floor(Math.random() * 3) + 3; // Random 3-5
      
      const prompt = `I am driving a truck from ${fromLocation} to ${toLocation} (Total distance: ${dist} km). 
      I have covered exactly ${currentKm} km and just detected a spoilage risk in my cargo.
      
      1. First, identify the real-world town, village, or highway area I am likely passing through at the ${currentKm} km mark of this specific route.
      2. Then, search for exactly ${buyerCount} REAL-WORLD agricultural buyers (Sabzi Mandis, FPOs, or large marts like Reliance Fresh/BigBasket) specifically in or very near that detected area.
      
      For each buyer, provide:
      - Name
      - Type (FPO, RETAIL, or WHOLESALE)
      - Real driving distance from this ${currentKm} km point (should be very close, e.g., 0.5km to 4km)
      - Contact person
      - Note about their buying habits
      - Outcome: Make exactly one 'reject' (due to strict quality or full inventory) and the rest 'offer' (negotiation).
      - If 'offer', provide realistic prices for Spinach and Broccoli. 
        IMPORTANT: Randomize these prices based on the current freshness (${sensors.freshness}/100) and market fluctuations. 
        Include an "estimation loss" factor where the price is lower than market rate due to the spoilage risk.
      - If 'reject', provide a detailed professional reason.
      
      Return the data as a JSON object:
      {
        "areaName": "Name of the town/area detected",
        "buyers": [
          { "id": "...", "name": "...", "type": "...", "distance": "...", "contact": "...", "note": "...", "outcome": "...", "rejectReason": "...", "prices": { "spinach": 0, "broccoli": 0, "total": 0 }, "url": "..." }
        ]
      }`;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
          tools: [{ googleMaps: {} }]
        }
      });

      let text = response.text || '{}';
      text = text.replace(/```json|```/g, '').trim();
      const result = JSON.parse(text);
      
      setCurrentArea(result.areaName || "Detected Vicinity");
      let data = result.buyers || [];
      
      // Extract grounding URLs if available
      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (groundingChunks) {
        data = data.map((item: any) => {
          const chunk = groundingChunks.find((c: any) => 
            c.maps?.title?.toLowerCase().includes(item.name.toLowerCase()) || 
            item.name.toLowerCase().includes(c.maps?.title?.toLowerCase())
          );
          return { ...item, url: chunk?.maps?.uri || item.url || null };
        });
      }

      setBuyers(data);
      const initialStatus: any = {};
      data.forEach((b: any) => initialStatus[b.id] = 'idle');
      setNegoStatus(initialStatus);
    } catch (error) {
      console.error("Error fetching buyers:", error);
      setCurrentArea("Nearby Area");
      const fallback: Buyer[] = [
        { id: '1', name: 'Local Sabzi Mandi', type: 'WHOLESALE', distance: '1.2 km', contact: 'Mandi Supervisor', note: 'High volume, low price', outcome: 'offer', prices: { spinach: Math.floor(22 + Math.random() * 8), broccoli: Math.floor(32 + Math.random() * 10), total: 0 } },
        { id: '2', name: 'Reliance Fresh Point', type: 'RETAIL', distance: '2.5 km', contact: 'Store Manager', note: 'Strict quality check', outcome: 'reject', rejectReason: 'Freshness index below 60%.' },
        { id: '3', name: 'Regional FPO Hub', type: 'FPO', distance: '0.8 km', contact: 'FPO Secretary', note: 'Supports local farmers', outcome: 'offer', prices: { spinach: Math.floor(28 + Math.random() * 7), broccoli: Math.floor(40 + Math.random() * 10), total: 0 } }
      ];
      // Calculate totals for fallback
      fallback.forEach(b => {
        if (b.prices) b.prices.total = (b.prices.spinach * 180) + (b.prices.broccoli * 120);
      });
      setBuyers(fallback);
    } finally {
      setIsSearching(false);
    }
  };

  const [totalDistance, setTotalDistance] = useState<number | null>(null);
  const [isCalculatingDistance, setIsCalculatingDistance] = useState(false);

  // Distance Estimates Lookup
  const getEstimatedDistance = (from: string, to: string) => {
    const f = from.toLowerCase();
    const t = to.toLowerCase();
    
    if ((f.includes('ludhiana') && t.includes('delhi')) || (f.includes('delhi') && t.includes('ludhiana'))) return 310;
    if ((f.includes('jalandhar') && t.includes('delhi')) || (f.includes('delhi') && t.includes('jalandhar'))) return 370;
    if ((f.includes('delhi') && t.includes('chandigarh')) || (f.includes('chandigarh') && t.includes('delhi'))) return 245;
    if ((f.includes('ludhiana') && t.includes('chandigarh')) || (f.includes('chandigarh') && t.includes('ludhiana'))) return 100;
    if ((f.includes('jalandhar') && t.includes('chandigarh')) || (f.includes('chandigarh') && t.includes('jalandhar'))) return 150;
    
    return 150; // Default fallback
  };

  const calculateRealDistance = async () => {
    if (!fromLocation || !toLocation) return;
    setIsCalculatingDistance(true);
    
    // Simulate a short "backend" delay
    setTimeout(() => {
      const dist = getEstimatedDistance(fromLocation, toLocation);
      setTotalDistance(dist);
      setIsCalculatingDistance(false);
    }, 800);
  };

  useEffect(() => {
    if (fromLocation && toLocation) {
      const timer = setTimeout(() => {
        calculateRealDistance();
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [fromLocation, toLocation]);

  // AI Logic - Negotiation
  const startNegotiation = async (buyer: Buyer) => {
    if (confirmedDeal) return;
    
    setNegoStatus(prev => ({ ...prev, [buyer.id]: 'negotiating' }));
    setNegotiations(prev => ({ ...prev, [buyer.id]: [
      { role: 'system', text: `Connecting to ${buyer.name}...` },
      { role: 'system', text: `Sharing farmer profile (ID: PB-2847 · Rating 4.8★)...` }
    ] }));

    try {
      const prompt = `You are HarvestGuard AI negotiating for a farmer. 
      Buyer: ${buyer.name} (${buyer.type}). 
      Cargo: 180kg Spinach, 120kg Broccoli. 
      Current Freshness: ${sensors.freshness}/100.
      Desired Outcome: ${buyer.outcome}.
      ${buyer.outcome === 'offer' ? `Target Price: ₹${buyer.prices?.spinach}/kg Spinach, ₹${buyer.prices?.broccoli}/kg Broccoli.` : `Reason for rejection: ${buyer.rejectReason}`}
      
      Generate a 5-turn realistic negotiation dialogue. 
      Return as a JSON array of objects: { role: 'ai' | 'buyer', text: string }.`;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });

      const dialogue = JSON.parse(response.text || '[]');
      
      // Simulate typing/delay for each message
      for (let i = 0; i < dialogue.length; i++) {
        await new Promise(r => setTimeout(r, 1000));
        setNegotiations(prev => ({
          ...prev,
          [buyer.id]: [...prev[buyer.id], { role: dialogue[i].role, text: dialogue[i].text }]
        }));
      }

      setNegoStatus(prev => ({ ...prev, [buyer.id]: buyer.outcome === 'offer' ? 'offered' : 'rejected' }));
    } catch (error) {
      console.error("Negotiation error:", error);
      setNegoStatus(prev => ({ ...prev, [buyer.id]: 'rejected' }));
    }
  };

  const acceptDeal = (buyer: Buyer) => {
    setConfirmedDeal(buyer);
    setNegoStatus(prev => {
      const updated = { ...prev };
      Object.keys(updated).forEach(id => {
        if (id === buyer.id) updated[id] = 'confirmed';
      });
      return updated;
    });
  };

  return (
    <div className="wrap min-h-screen pb-20">
      {/* HEADER */}
      <header className="hdr flex items-center justify-between border-b border-b1 pb-4 mb-6">
        <div className="brand flex items-center gap-3">
          <div className="brand-icon w-10 h-10 bg-linear-to-br from-gd to-green-primary rounded-xl flex items-center justify-center text-xl shadow-[0_0_20px_rgba(61,220,132,0.2)]">
            🌾
          </div>
          <div>
            <h1 className="brand-name font-syne text-xl font-extrabold text-green-primary tracking-tight">HARVESTGUARD AI</h1>
            <p className="brand-sub font-mono text-[10px] text-t3 uppercase tracking-widest">Post-Harvest Smart Negotiation · v2.1</p>
          </div>
        </div>
        <div className="live-chip flex items-center gap-2 font-mono text-xs text-green-primary bg-gs border border-gd rounded-full px-3 py-1.5">
          <div className="dot w-2 h-2 rounded-full bg-green-primary dot-blink" />
          TRUCK-042 · LIVE
        </div>
      </header>

      {/* ROUTE SELECTION */}
      {!isJourneyStarted && (
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="card"
        >
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1">
              <label className="block font-mono text-[10px] text-t3 uppercase tracking-widest mb-2">Origin</label>
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-t3" />
                <input 
                  type="text" 
                  value={fromLocation}
                  onChange={(e) => setFromLocation(e.target.value)}
                  className="w-full bg-s2 border border-b1 rounded-lg py-2.5 pl-10 pr-4 text-sm focus:border-green-primary outline-hidden transition-colors"
                  placeholder="Enter origin..."
                />
              </div>
            </div>
            <div className="flex items-center justify-center pt-6">
              <ArrowRight className="text-t3 hidden md:block" />
            </div>
            <div className="flex-1">
              <label className="block font-mono text-[10px] text-t3 uppercase tracking-widest mb-2">Destination</label>
              <div className="relative">
                <Navigation className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-t3" />
                <input 
                  type="text" 
                  value={toLocation}
                  onChange={(e) => setToLocation(e.target.value)}
                  className="w-full bg-s2 border border-b1 rounded-lg py-2.5 pl-10 pr-4 text-sm focus:border-green-primary outline-hidden transition-colors"
                  placeholder="Enter destination..."
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* CONTROLS */}
      <div className="flex flex-wrap gap-3 mb-6">
        <button 
          onClick={startJourney} 
          disabled={isJourneyStarted || isCalculatingDistance || !totalDistance}
          className="btn-primary flex-1 min-w-[160px] flex items-center justify-center gap-2"
        >
          {isCalculatingDistance ? <RefreshCw className="w-4 h-4 animate-spin" /> : isJourneyStarted ? <Activity className="w-4 h-4" /> : '▶'} {isCalculatingDistance ? 'CALCULATING...' : 'START JOURNEY'}
        </button>
        <button 
          onClick={triggerSpike} 
          disabled={!isJourneyStarted || isDanger}
          className="btn-warn flex-1 min-w-[160px] flex items-center justify-center gap-2"
        >
          <AlertTriangle className="w-4 h-4" /> SIMULATE SPOILAGE RISK
        </button>
        <button 
          onClick={resetAll}
          className="btn-ghost flex-1 min-w-[160px] flex items-center justify-center gap-2"
        >
          <RefreshCw className="w-4 h-4" /> RESET
        </button>
      </div>

      {/* ROUTE PROGRESS */}
      <div className="card">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-mono text-[10px] text-t3 uppercase tracking-[2px]">📍 Active Route</h3>
          {isDanger && (
            <span className="text-red-primary font-mono text-[10px] flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" /> CRITICAL ALERT
            </span>
          )}
        </div>
        <div className="relative h-11 flex items-center my-2">
          <div className="absolute h-0.5 w-full bg-b1 rounded-full" />
          <motion.div 
            className="absolute h-0.5 bg-linear-to-r from-green-primary to-amber-primary rounded-full"
            animate={{ width: `${routePct}%` }}
            transition={{ duration: 0.8 }}
          />
          <motion.div 
            className="absolute text-2xl -translate-x-1/2 drop-shadow-[0_0_6px_rgba(61,220,132,0.3)] scale-x-[-1]"
            animate={{ left: `${routePct}%` }}
            transition={{ duration: 0.8 }}
          >
            🚛
          </motion.div>
          <div className="absolute w-2.5 h-2.5 rounded-full left-0 bg-green-primary -translate-y-1/2 top-1/2" />
          <div className="absolute w-2.5 h-2.5 rounded-full right-0 bg-t3 -translate-y-1/2 top-1/2" />
        </div>
        <div className="flex justify-between text-[11px] font-mono text-t3 mt-2">
          <div><span className="text-t1 font-semibold block">{fromLocation}</span>Origin</div>
          <div className="text-center">
            <span className="text-t1 font-semibold block">
              {isCalculatingDistance ? 'Calculating...' : totalDistance ? `${(routePct / 100 * totalDistance).toFixed(1)} / ${totalDistance} km` : 'Enter Locations'}
            </span>
            <span className={cn(isDanger ? "text-red-primary" : "text-green-primary")}>
              {isDanger ? '⚠ QUALITY ALERT' : (isJourneyStarted && totalDistance) ? `ETA: ${Math.ceil((totalDistance - (routePct / 100 * totalDistance)) / 40 * 60)} min` : 'Waiting...'}
            </span>
          </div>
          <div className="text-right"><span className="text-t1 font-semibold block">{toLocation}</span>Destination</div>
        </div>
      </div>

      {/* SENSORS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className={cn("sensor-card", sensors.temp > 12 ? "crit" : sensors.temp > 8 ? "warn" : "")}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[9px] text-t3 uppercase tracking-widest">🌡 Temperature</span>
            <Thermometer className={cn("w-3 h-3", sensors.temp > 12 ? "text-red-primary" : "text-green-primary")} />
          </div>
          <div className={cn("font-syne text-3xl font-extrabold", sensors.temp > 12 ? "text-red-primary" : sensors.temp > 8 ? "text-amber-primary" : "text-green-primary")}>
            {sensors.temp}°C
          </div>
          <p className="text-[10px] text-t3 mt-1 font-mono">{sensors.temp > 12 ? 'CRITICAL: Too Hot' : 'Refrigerated'}</p>
          <div className="h-1 bg-b1 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-green-primary" style={{ width: `${Math.min(sensors.temp * 5, 100)}%`, backgroundColor: sensors.temp > 12 ? 'var(--color-red-primary)' : 'var(--color-green-primary)' }} />
          </div>
        </div>

        <div className={cn("sensor-card", sensors.humidity < 50 ? "crit" : sensors.humidity < 62 ? "warn" : "")}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[9px] text-t3 uppercase tracking-widest">💧 Humidity</span>
            <Droplets className="w-3 h-3 text-blue-primary" />
          </div>
          <div className={cn("font-syne text-3xl font-extrabold", sensors.humidity < 50 ? "text-red-primary" : "text-green-primary")}>
            {sensors.humidity}%
          </div>
          <p className="text-[10px] text-t3 mt-1 font-mono">{sensors.humidity < 50 ? 'Low RH' : 'Optimal'}</p>
          <div className="h-1 bg-b1 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-blue-primary" style={{ width: `${sensors.humidity}%` }} />
          </div>
        </div>

        <div className={cn("sensor-card", sensors.freshness < 45 ? "crit" : sensors.freshness < 65 ? "warn" : "")}>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[9px] text-t3 uppercase tracking-widest">🔬 Freshness</span>
            <Activity className="w-3 h-3 text-purple-primary" />
          </div>
          <div className={cn("font-syne text-3xl font-extrabold", sensors.freshness < 45 ? "text-red-primary" : sensors.freshness < 65 ? "text-amber-primary" : "text-green-primary")}>
            {sensors.freshness}
          </div>
          <p className="text-[10px] text-t3 mt-1 font-mono">/ 100 — {sensors.freshness > 80 ? 'Excellent' : 'Degrading'}</p>
          <div className="h-1 bg-b1 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-purple-primary" style={{ width: `${sensors.freshness}%` }} />
          </div>
        </div>
      </div>

      {/* VEGGIES */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {veggies.map((v, i) => (
          <div key={i} className={cn("bg-s1 border border-b1 rounded-xl p-3 text-center transition-colors", v.score < 45 ? "border-red-primary/40" : v.score < 65 ? "border-amber-primary/40" : "")}>
            <div className="text-2xl mb-1">{v.icon}</div>
            <div className="text-[11px] font-semibold text-t1 mb-1">{v.name}</div>
            <div className={cn("font-mono text-lg font-bold", v.score < 45 ? "text-red-primary" : v.score < 65 ? "text-amber-primary" : "text-green-primary")}>
              {v.score.toFixed(0)}%
            </div>
            <div className="text-[9px] text-t3 font-mono">{v.qty}</div>
          </div>
        ))}
      </div>

      {/* DANGER ALERT & SEARCH */}
      <AnimatePresence>
        {isDanger && (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-linear-to-br from-[#160808] to-[#1c0b0b] border border-red-primary/40 rounded-2xl p-5 mb-6"
          >
            <div className="flex items-center gap-3 mb-3">
              <AlertTriangle className="text-red-primary w-6 h-6" />
              <h4 className="font-syne text-base font-bold text-red-primary">AI SPOILAGE RISK DETECTED</h4>
            </div>
            <p className="text-sm text-[#ffbbbb] leading-relaxed mb-4">
              Temperature spike to <strong>{sensors.temp}°C</strong> detected. Freshness index dropping. 
              <strong> Spinach</strong> and <strong>Broccoli</strong> will fall below safe threshold before destination.
              Estimated loss: <strong>₹42,000+</strong>.
            </p>
            <button 
              onClick={findBuyers}
              disabled={isSearching || buyers.length > 0}
              className="w-full bg-red-primary text-white font-syne font-bold py-3 rounded-xl flex items-center justify-center gap-2 hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              {isSearching ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              {isSearching ? 'SCANNING NEARBY BUYERS...' : 'ACTIVATE AI — SEARCH & NEGOTIATE'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* BUYERS LIST */}
      {buyers.length > 0 && (
        <div className="mb-6">
          <h3 className="font-syne text-sm font-bold text-green-primary mb-4 flex items-center gap-2">
            <Store className="w-4 h-4" /> 
            {currentArea ? `NEARBY BUYERS IN ${currentArea.toUpperCase()}` : 'NEARBY BUYERS'} — REAL-TIME NEGOTIATION
          </h3>
          <div className="space-y-4">
            {buyers.map((buyer) => (
              <div 
                key={buyer.id} 
                className={cn(
                  "bg-s1 border border-b1 rounded-2xl overflow-hidden transition-all",
                  negoStatus[buyer.id] === 'negotiating' && "border-amber-primary",
                  negoStatus[buyer.id] === 'confirmed' && "border-green-primary bg-linear-to-br from-[#0d1f12] to-[#102016]"
                )}
              >
                <div className="p-4 flex flex-col sm:flex-row gap-4">
                  <div className="text-3xl">
                    {buyer.type === 'FPO' ? '🌾' : buyer.type === 'RETAIL' ? '🛒' : '🏪'}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h5 className="font-syne font-bold text-t1">
                        {buyer.url ? (
                          <a href={buyer.url} target="_blank" rel="noopener noreferrer" className="hover:text-green-primary underline decoration-dotted underline-offset-4">
                            {buyer.name}
                          </a>
                        ) : (
                          buyer.name
                        )}
                      </h5>
                      <span className={cn(
                        "text-[9px] px-2 py-0.5 rounded-full font-mono font-bold border",
                        buyer.type === 'FPO' ? "bg-[#0d2e16] text-green-primary border-[#1e5c30]" :
                        buyer.type === 'RETAIL' ? "bg-[#0d1e2e] text-blue-primary border-[#1e3f5c]" :
                        "bg-[#2a1800] text-amber-primary border-[#5c3200]"
                      )}>
                        {buyer.type}
                      </span>
                    </div>
                    <p className="text-[10px] text-t3 font-mono leading-relaxed">
                      📍 {buyer.distance} away · 📞 {buyer.contact}<br />
                      💬 {buyer.note}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className={cn(
                      "text-[10px] px-2.5 py-1 rounded-full font-mono font-bold border",
                      negoStatus[buyer.id] === 'idle' ? "bg-s2 text-t3 border-b1" :
                      negoStatus[buyer.id] === 'negotiating' ? "bg-[#2a1e00] text-amber-primary border-[#5c3d00]" :
                      negoStatus[buyer.id] === 'rejected' ? "bg-[#1f0808] text-red-primary border-[#5c1010]" :
                      "bg-[#0d2216] text-green-primary border-[#1e5c30]"
                    )}>
                      {negoStatus[buyer.id]?.toUpperCase()}
                    </span>
                    <button 
                      onClick={() => startNegotiation(buyer)}
                      disabled={negoStatus[buyer.id] !== 'idle' || !!confirmedDeal}
                      className="text-[10px] font-mono font-bold border border-green-primary text-green-primary px-3 py-1.5 rounded-lg hover:bg-green-primary hover:text-bg transition-colors disabled:opacity-30"
                    >
                      NEGOTIATE →
                    </button>
                  </div>
                </div>

                {/* CHAT THREAD */}
                {negotiations[buyer.id] && (
                  <div className="border-t border-b1 bg-bg/50 p-4">
                    <div className="max-h-60 overflow-y-auto space-y-3 mb-4 font-mono text-xs">
                      {negotiations[buyer.id].map((msg, idx) => (
                        <div key={idx} className={cn("flex flex-col", msg.role === 'ai' ? "items-start" : msg.role === 'buyer' ? "items-end" : "items-center")}>
                          <span className={cn("text-[9px] uppercase tracking-widest mb-1 opacity-60", msg.role === 'ai' ? "text-green-primary" : msg.role === 'buyer' ? "text-amber-primary" : "text-t3")}>
                            {msg.role === 'ai' ? '🤖 HarvestGuard AI' : msg.role === 'buyer' ? buyer.name : 'System'}
                          </span>
                          <div className={cn(
                            "max-w-[85%] p-2 rounded-lg",
                            msg.role === 'ai' ? "bg-s1 text-t1" : msg.role === 'buyer' ? "bg-s2 text-t2" : "text-t3 italic"
                          )}>
                            <Markdown>{msg.text}</Markdown>
                          </div>
                        </div>
                      ))}
                    </div>

                    {negoStatus[buyer.id] === 'offered' && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-gs border border-gd rounded-xl p-3 flex items-center justify-between"
                      >
                        <div className="flex gap-4">
                          <div className="text-center">
                            <div className="text-green-primary font-syne font-bold">₹{buyer.prices?.spinach}/kg</div>
                            <div className="text-[9px] text-t3 font-mono uppercase">Spinach</div>
                          </div>
                          <div className="text-center">
                            <div className="text-green-primary font-syne font-bold">₹{buyer.prices?.broccoli}/kg</div>
                            <div className="text-[9px] text-t3 font-mono uppercase">Broccoli</div>
                          </div>
                          <div className="text-center">
                            <div className="text-green-primary font-syne font-bold">₹{buyer.prices?.total.toLocaleString()}</div>
                            <div className="text-[9px] text-t3 font-mono uppercase">Total</div>
                          </div>
                        </div>
                        <button 
                          onClick={() => acceptDeal(buyer)}
                          disabled={!!confirmedDeal}
                          className="bg-green-primary text-bg font-syne font-bold px-4 py-2 rounded-lg text-xs hover:opacity-90 transition-opacity disabled:opacity-30"
                        >
                          ACCEPT DEAL
                        </button>
                      </motion.div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* CONFIRMATION */}
      {confirmedDeal && (
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="bg-linear-to-br from-[#0a1f12] to-[#0d2616] border border-green-primary rounded-2xl p-6 text-center"
        >
          <div className="w-16 h-16 bg-green-primary/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="text-green-primary w-10 h-10" />
          </div>
          <h2 className="font-syne text-2xl font-extrabold text-green-primary mb-2">DEAL CONFIRMED</h2>
          <p className="text-t2 text-sm mb-6">Loss prevented. Truck rerouted to {confirmedDeal.name}.</p>
          
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <div className="bg-s2 border border-b1 rounded-xl p-4">
              <div className="text-green-primary font-syne font-bold text-lg">{confirmedDeal.name.split('—')[0]}</div>
              <div className="text-[10px] text-t3 font-mono uppercase mt-1">Buyer</div>
            </div>
            <div className="bg-s2 border border-b1 rounded-xl p-4">
              <div className="text-green-primary font-syne font-bold text-lg">₹{confirmedDeal.prices?.spinach}/kg · ₹{confirmedDeal.prices?.broccoli}/kg</div>
              <div className="text-[10px] text-t3 font-mono uppercase mt-1">Agreed Rates</div>
            </div>
            <div className="bg-s2 border border-b1 rounded-xl p-4">
              <div className="text-green-primary font-syne font-bold text-lg">₹{confirmedDeal.prices?.total.toLocaleString()}</div>
              <div className="text-[10px] text-t3 font-mono uppercase mt-1">Total Recovery</div>
            </div>
          </div>
          
          <p className="text-[11px] text-t3 font-mono">
            Truck ETA rerouted · SMS confirmation sent to farmer · Buyer notified
          </p>
        </motion.div>
      )}

      <footer className="text-center font-mono text-[10px] text-t3 border-t border-b1 pt-6 mt-12">
        HARVESTGUARD AI · POWERED BY GEMINI · REAL-TIME NEGOTIATION ENGINE
      </footer>
    </div>
  );
}
