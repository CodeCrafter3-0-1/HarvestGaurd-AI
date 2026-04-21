# 🍎 HarvestGuard AI
> **Team:** EcoEngineers | **Team ID:** OI006  
> **Transforming Reactive Logistics into Active Rescue.**  
> *A real-time IoT platform using Grok AI and ESP32 sensors to proactively rescue perishable crops through automated freshness tracking and instant buyer negotiation.*

---

## 🚀 The Vision
Every year, over 30% of harvested produce is lost during transit due to climate fluctuations. **HarvestGuard AI** is building a bridge between the farm and the table by monitoring freshness in real-time. 

When a truck's cargo shows signs of spoilage, the system doesn't just send an alert—it **negotiates a new deal.** Using **Grok AI (xAI)**, the platform automatically finds nearby buyers, suggests a fair market price, and reroutes the load before it's too late.

---

## ✨ Key Features

- 🕵️ **Smart IoT Monitoring:** Real-time logging of Temperature, Humidity, and Gas levels (CO2/VOCs) using ESP32 edge devices.
- 🧠 **AI Negotiation Engine:** Integrated with **Grok AI** to simulate multi-buyer negotiations and dynamic pricing when freshness thresholds are breached.
- 🌍 **Vibrant Localization:** Dedicated support for **Punjabi**, ensuring local farmers and transporters can access the tech in their native language.
- ⚡ **Live Dashboard:** High-fidelity React dashboard with instant sensor updates via WebSockets.
- 🛡️ **Edge Freshness Logic:** An onboard scoring algorithm (0-100) that predicts spoilage before it’s visible to the human eye.

---

## 🛠️ Tech Stack

### **Hardware (IoT)**
- **ESP32** (Micro-controller)
- **DHT22** (Precision Temperature & Humidity)
- **MQ135** (Air Quality & Produce Gas Emissions)
- **C++ (Arduino)** (On-device edge computing)

### **Backend & AI**
- **Node.js (Express)** (Core server architecture)
- **Grok AI (xAI API)** (Intelligent Negotiation Engine)
- **PostgreSQL** (High-traffic sensor data persistence)
- **WebSockets (WS)** (Instant bi-directional communication)

### **Frontend**
- **React / Vite** (Modern, ultra-fast UI)
- **TailwindCSS** (Premium aesthetic design)
- **Lucide Icons** (Visual clarity)

---

## 📐 Architecture

```mermaid
graph LR
    A[ESP32 Sensors] -->|WiFi/POST| B[Node.js Backend]
    B -->|Save| C[(PostgreSQL Database)]
    B -->|Threshold Breach| D[Grok AI Engine]
    D -->|Find Buyers| E[Negotiation Hub]
    E -->|Real-time Socket| F[Farmer Dashboard]
    F -->|Accept Deal| G[Reroute & Rescue]
```

---

## 📦 Getting Started

### 1. Hardware Setup (ESP32)
1. Flash the `harvestguard_sensor.ino` file using Arduino IDE.
2. Ensure the **DHT22** and **MQ135** sensors are wired to GPIO4 and GPIO34 respectively.
3. Configure your WiFi credentials and backend IP in the sketch.

### 2. Backend Installation
```bash
# Clone the repository
git clone [your-repo-link]
cd hackathon

# Setup backend
# Copy .env.example to .env and add your GROK_API_KEY
npm install
node server.js
```

### 3. Frontend Installation
```bash
cd front
npm install
npm run dev
```

---

## 🌾 Localization Support
We believe technology belongs to those who grow the food. HarvestGuard AI is fully localized for:
- 🇮🇳 **Punjabi (Gurmukhi)**

---

## 👤 Contributors
- Built with ❤️ for the Hackathon by **Team EcoEngineers (OI006)**

---

*“Saving the harvest, one truck at a time.”*
