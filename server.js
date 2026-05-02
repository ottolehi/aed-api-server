// ============================================================================
// EXTERNAL LIBRARIES
// ============================================================================
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());

// ============================================================================
// THE KEY HUNTER (Automated Security Bypass)
// ============================================================================
let cachedApiKey = null;
let keyTimestamp = 0;

async function getValidApiKey() {
  const now = Date.now();
  
  // If we have a key and it is less than 6 hours old, keep using it
  if (cachedApiKey && (now - keyTimestamp < 6 * 60 * 60 * 1000)) {
    return cachedApiKey;
  }

  console.log("\n Hunting for a fresh defi.fi API key...");
  try {
    // Visit the homepage just like a normal web browser
    const response = await axios.get('https://defi.fi/', {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }
    });
    
    // Regular Expression (RegEx) to scan the HTML and extract the alphanumeric key
    // It looks for "apiKey", ignores equal signs or quotes, and grabs the 8-15 character code
    const match = response.data.match(/apiKey["'\s:=]+([a-z0-9]{8,15})/i);
    
    if (match && match[1]) {
      cachedApiKey = match[1];
      keyTimestamp = now;
      console.log(`Success! New API Key secured: ${cachedApiKey}`);
      return cachedApiKey;
    } else {
      throw new Error("Could not find the key pattern in the website code.");
    }
  } catch (error) {
    console.error("Key Failed:", error.message);
    return null; 
  }
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function getDistance(lat1, lon1, lat2, lon2) {
  const earthRadiusKm = 6371; 
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)); 
  return earthRadiusKm * c; 
}

async function getAedDetails(id, currentKey) {
  try {
    const detailUrl = `https://defi.fi/wp-json/swiss/v1/defi/public/${id}?apiKey=${currentKey}`;
    const response = await axios.get(detailUrl, {
      headers: { 'User-Agent': 'Haaga-Helia-IoT-Project/1.0' }
    });
    return response.data;
  } catch (error) {
    return null;
  }
}

// ============================================================================
// API ENDPOINT (For the LilyGo)
// ============================================================================

app.get('/api/aed', async (req, res) => {
  try {
    const myLat = parseFloat(req.query.lat);
    const myLon = parseFloat(req.query.lon);

    if (!myLat || !myLon) {
      return res.status(400).json({ error: "Missing latitude or longitude parameters" });
    }

    console.log(`\n[${new Date().toLocaleTimeString()}] LilyGo requested AEDs for: ${myLat}, ${myLon}`);

    // 1. Get a valid API key (either from cache or by hunting a new one)
    const API_KEY = await getValidApiKey();
    if (!API_KEY) {
      return res.status(500).json({ error: "Failed to bypass security token." });
    }

    // 2. Fetch the master list using the fresh key
    const masterListUrl = `https://defi.fi/wp-json/swiss/v1/defi/public?apiKey=${API_KEY}`; 
    const response = await axios.get(masterListUrl, {
      headers: { 'User-Agent': 'Haaga-Helia-IoT-Project/1.0' }
    });

    const allAeds = response.data; 
    let distances = [];

    // 3. Calculate distances
    for (let i = 0; i < allAeds.length; i++) {
      const aed = allAeds[i];
      const aedLat = aed.lat || (aed.location && aed.location.lat);
      const aedLng = aed.lng || (aed.location && aed.location.lng);

      if (aedLat && aedLng) {
        const dist = getDistance(myLat, myLon, aedLat, aedLng);
        distances.push({ id: aed.id, distance: dist });
      }
    }

    // 4. Sort and grab top 3
    distances.sort((a, b) => a.distance - b.distance);
    const top3 = distances.slice(0, 3);

    // 5. Build the final clean array for the LilyGo
    let finalResults = [];

    for (let i = 0; i < top3.length; i++) {
      const aedBasic = top3[i];
      const details = await getAedDetails(aedBasic.id, API_KEY);

      if (details) {
        finalResults.push({
          distance_km: aedBasic.distance.toFixed(2),
          building: details.title,
          address: details.address,
          instructions: details.addressDetails ? details.addressDetails.replace(/<[^>]*>?/gm, ' ').trim() : 'No instructions.',
          hours: details.availabilityDetails ? details.availabilityDetails.replace(/<[^>]*>?/gm, ' ').trim() : 'Hours unknown.'
        });
      }
    }

    // Send the perfect JSON package back to the LilyGo
    res.json(finalResults);

  } catch (error) {
    console.error("Server Error:", error.message);
    res.status(500).json({ error: "Failed to fetch AED data" });
  }
});

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Haaga-Helia AED API Server is awake and listening on port ${PORT}`);
  console.log(`Test URL: http://localhost:${PORT}/api/aed?lat=60.201709&lon=24.934197`);
});