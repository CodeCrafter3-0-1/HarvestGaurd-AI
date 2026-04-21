# HarvestGuard AI - Fixed Vendor Demo

This is a React application demonstrating a fixed-vendor negotiation system for agricultural produce. Instead of AI-based vendor discovery, it uses 6 predefined vendors with scripted negotiations.

## Features

- React 19 with TypeScript
- Vite for fast development and building
- Tailwind CSS v4 for styling
- **Fixed 6-vendor system** with predefined negotiation scripts
- Real-time ESP32 sensor integration for temperature, humidity, and freshness monitoring
- Automated spoilage detection and vendor negotiation triggering

## Fixed Vendors

1. **Punjab Sabzi Mandi** (WHOLESALE) - Offers competitive bulk prices
2. **BigBasket Distribution Center** (RETAIL) - Rejects below 75% freshness
3. **Reliance Fresh Outlet** (RETAIL) - Premium retail pricing
4. **Farmer Producer Organization** (FPO) - Farmer-supportive cooperative
5. **Local Vegetable Market** (WHOLESALE) - Rejects when at capacity
6. **DMart Wholesale** (RETAIL) - Large retail chain bulk purchasing

## Negotiation Flow

- **4 vendors offer deals** with different pricing strategies
- **2 vendors reject** based on quality or capacity constraints
- **5-turn scripted dialogues** for realistic negotiation experience
- **Price calculation** based on current freshness levels
- **User selection** from final offers

## Getting Started

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm run dev
   ```

3. Open [http://localhost:5173](http://localhost:5173) in your browser.

## ESP32 Sensor Integration

The app now receives real-time sensor data from an ESP32 device via WebSocket connection.

### Setting up ESP32

1. **Hardware Requirements:**
   - ESP32 board
   - DHT11/DHT22 temperature & humidity sensor (or analog sensors)
   - WiFi connection

2. **Software Setup:**
   - Install Arduino IDE
   - Install ESP32 board support
   - Install required libraries:
     - `WebSockets` by Markus Sattler
     - `DHT sensor library` by Adafruit

3. **Upload Code:**
   - Open `esp32_websocket_server.ino` in Arduino IDE
   - Update WiFi credentials:
     ```cpp
     const char* ssid = "YOUR_WIFI_SSID";
     const char* password = "YOUR_WIFI_PASSWORD";
     ```
   - Upload to your ESP32

4. **Connection:**
   - ESP32 will connect to WebSocket server at `ws://localhost:8080`
   - The web app will show connection status in the controls section
   - Sensor data will update automatically every 2 seconds

### Sensor Data Format

The ESP32 sends JSON data in this format:
```json
{
  "sensors": {
    "temp": 4.2,
    "humidity": 72.5
  }
}
```

The app calculates freshness index based on temperature and humidity readings.

## Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run TypeScript checking

## Project Structure

- `src/` - Source code
  - `App.tsx` - Main app component with sensor integration
  - `main.tsx` - Entry point
  - `index.css` - Global styles with Tailwind
- `public/` - Static assets
- `esp32_websocket_server.ino` - ESP32 WebSocket server code
- `package.json` - Dependencies and scripts
