/*
 * Interactive US county map that displays emergency contact information when a
 * county is clicked. The page pulls TopoJSON of US counties from a CDN and
 * converts it to GeoJSON. Emergency contact information is loaded from local
 * JSON files (one per state). When a user clicks on a county the script
 * attempts to match the county and state to the corresponding record in the
 * contact dataset. If a record is found, the panel shows the EMA and
 * sheriff's office phone numbers; otherwise it indicates that data is not
 * available.
 */

// Initialize Leaflet map centered on the continental US
const map = L.map('map', {
  minZoom: 4,
  maxZoom: 10,
  zoomSnap: 0.5,
}).setView([37.8, -96], 4);

// Add OpenStreetMap basemap tiles
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap contributors',
}).addTo(map);

// Container for emergency contact data keyed by state and county
let contactDataByState = {};

// Path to the combined contacts dataset.  This JSON file contains
// records for every county across the lower 48 states.  Each record has
// properties: state, county, ema_phone, sheriff_phone (and potentially
// ema_website).  During initialization we build a nested lookup table
// keyed by lower‐cased state and county names.
const CONTACTS_URL = 'all_states_contacts.json';

/**
 * Fetch the combined emergency contacts dataset and populate
 * `contactDataByState`.  The resulting structure looks like:
 * {
 *   'alabama': {
 *     'autauga': { state: 'Alabama', county: 'Autauga', ema_phone: '...', ... },
 *     ...
 *   },
 *   'alaska': { ... },
 *   ...
 * }
 *
 * Returns a promise that resolves when the dataset has been loaded.
 */
function loadContactData() {
  return fetch(CONTACTS_URL)
    .then(response => response.json())
    .then(data => {
      contactDataByState = {};
      data.forEach(entry => {
        const stateKey = String(entry.state || '').toLowerCase().trim();
        const countyKey = String(entry.county || '').toLowerCase().trim();
        if (!contactDataByState[stateKey]) contactDataByState[stateKey] = {};
        contactDataByState[stateKey][countyKey] = entry;
      });
    })
    .catch(err => {
      console.error('Error loading contact data:', err);
    });
}

// Helper to find contact data by state and county name
function lookupContact(stateName, countyName) {
  const stateKey = stateName.toLowerCase();
  const countyKey = countyName.toLowerCase();
  const stateData = contactDataByState[stateKey];
  if (!stateData) return null;
  return stateData[countyKey] || null;
}

// Create information panel update function
function updateInfoPanel(title, contentHtml) {
  document.getElementById('info-title').textContent = title;
  document.getElementById('info-content').innerHTML = contentHtml;
}

// Load TopoJSON for US counties and states. Use us-atlas from jsDelivr. When
// fetched, convert to GeoJSON using topojson-client.
function loadCountyMap() {
  // URLs for TopoJSON (states and counties)
  const TOPO_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json';
  return fetch(TOPO_URL)
    .then(resp => resp.json())
    .then(topoData => {
      // Extract county and state features
      const counties = topojson.feature(topoData, topoData.objects.counties).features;
      const states = topojson.feature(topoData, topoData.objects.states).features;
      // Build mapping from state FIPS to state name for quick lookup
      const stateNameById = {};
      states.forEach(feat => {
        stateNameById[feat.id] = feat.properties.name;
      });
      // Style for each county polygon
      function countyStyle() {
        return {
          fillColor: '#A8DADC',
          weight: 1,
          opacity: 1,
          color: '#FFFFFF',
          dashArray: '3',
          fillOpacity: 0.7,
        };
      }
      // Event handler for county clicks
      function onEachCounty(feature, layer) {
        layer.on({
          click: e => {
            const countyName = feature.properties.name || '';
            const stateFips = feature.properties.state; // numeric string
            const stateName = stateNameById[stateFips] || 'Unknown';
            // Remove trailing "County" from countyName if present
            const cleanedCounty = countyName.replace(/\s+County$/i, '');
            const record = lookupContact(stateName, cleanedCounty);
            let html;
            if (record) {
              html =
                '<strong>' + cleanedCounty + ', ' + stateName + '</strong><br>' +
                'EMA Phone: ' + record.ema_phone + '<br>' +
                'Sheriff Phone: ' + record.sheriff_phone;
            } else {
              html =
                '<strong>' + cleanedCounty + ', ' + stateName + '</strong><br>' +
                'Emergency contact information not available.';
            }
            updateInfoPanel('Emergency Contacts', html);
          },
        });
      }
      // Add counties to map
      // Filter out counties belonging to Alaska (state FIPS 02), Hawaii (15)
      // and Puerto Rico (72) to focus on the lower 48 states.  Each
      // county feature has a `properties.state` field containing the
      // two‐digit state FIPS code as a string.  We skip any counties
      // whose state FIPS code is not present in our dataset.
      const filteredCounties = counties.filter(f => {
        const fips = String(f.properties.state);
        return !['02', '15', '72'].includes(fips);
      });
      L.geoJSON(filteredCounties, {
        style: countyStyle,
        onEachFeature: onEachCounty,
      }).addTo(map);
    });
}

// Kick off loading
loadContactData().then(() => {
  loadCountyMap().catch(err => {
    console.error('Error loading map:', err);
  });
});