import { safeSave } from './safe-save.js';

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://mcuhtmzkszuhhyhydivj.supabase.co';

const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1jdWh0bXprc3p1aGh5aHlkaXZqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDM5NTIzMDIsImV4cCI6MjA1OTUyODMwMn0.UYL-lVnxir4WBpbU-MWRwP1jAl7S21S-z_mVwUgt8xE';

const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
);

window.supabase = supabase;

// ================= RETRIEVE POPUP BUTTON VISIBILITY =================

const mainButtonsToHide = [
    document.getElementById("startRouteButton"),
    document.getElementById("stopRouteButton"),
    document.getElementById("fetchNearbyRoutesButton"),
    document.getElementById("fetchNearbyTrainingsButton"),
    document.getElementById("fetchCustomPlaylistButton"),
    document.getElementById("fetchAddTrainingButton")
];

// Sakrij glavne dugmiće
function hideMainButtons() {
    mainButtonsToHide.forEach(button => {
        if (button) {
            button.style.display = "none";
        }
    });
}

// Vrati glavne dugmiće
function showMainButtons() {
    mainButtonsToHide.forEach(button => {
        if (button) {
            button.style.display = "";
        }
    });
}

// supabase.auth.getSession()
//     .then(({ data, error }) => {
//         if (error) {
//             console.error("❌ Supabase connection error:", error);
//             return;
//         }

//         console.log("✅ Supabase connected!");
//         console.log("Current session:", data.session);
//     });

// =================== KV FIT AUTH GUARD ===================

const { data: { session }, error } = await supabase.auth.getSession();

if (error) {
    console.error("❌ Session verification failed:", error);
    throw error;
}

if (!session) {
    console.warn("⚠️ No active session. Redirecting to login...");
    window.location.replace("/login.html");
    throw new Error("KV Fit: Authentication required.");
}

console.log("✅ Authenticated user:", session.user.id);

// ======================================
// KV FIT - CALORIES CALCULATION
// ======================================

let userWeightKg = null;
let totalCalories = 0;

// Učitavanje težine prijavljenog korisnika
async function loadUserWeight() {
    const { data, error } = await supabase
        .from("user_weights")
        .select("weight_kg")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) {
        console.error("Weight loading error:", error);
        throw error;
    }

    if (!data || !Number.isFinite(Number(data.weight_kg)) ||
        Number(data.weight_kg) <= 0) {
        throw new Error("Korisnik nema ispravnu unetu težinu.");
    }

    userWeightKg = Number(data.weight_kg);

    console.log("User weight:", userWeightKg, "kg");
}

// ======================================
// KV FIT - STRENGTH TRAINING CALORIES
// ======================================

function calculateTrainingCalories({
    duration,
    restTime = 0,
    pushUps = 0,
    pullUps = 0,
    sitUps = 0,       // Existing field: Squats
    absCount = 0,     // Abdominal sit-ups
    otherExercises = []
}) {
    const weight = Number(userWeightKg);
    duration = Number(duration);
    restTime = Number(restTime);

    if (
        !Number.isFinite(weight) || weight <= 0 ||
        !Number.isFinite(duration) || duration <= 0 ||
        !Number.isFinite(restTime) ||
        restTime < 0 ||
        restTime > duration
    ) {
        return null;
    }

    const values = [
        Number(pushUps),
        Number(pullUps),
        Number(sitUps),
        Number(absCount)
    ];

    if (values.some(v => !Number.isFinite(v) || v < 0)) {
        return null;
    }

    const [push, pull, squats, abs] = values;

    // Normalizacija naziva vežbi
    function normalizeExerciseName(name) {
        return String(name || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "dj")
            .replace(/[^a-z0-9]+/g, " ")
            .trim()
            .replace(/\s+/g, " ");
    }

    // Faktori vežbi
  const exerciseFactors = {
    // Grudi
    "bench": 1.3,
    "bench press": 1.3,
    "benchpress": 1.3,
    "kosi bench": 1.3,
    "incline bench": 1.3,
    "incline bench press": 1.3,
    "dumbbell press": 1.2,
    "potisak bucicama": 1.2,
    "fly": 0.9,
    "pec deck": 0.9,

    // Ledja
    "lat": 1.2,
    "lat sprava": 1.2,
    "lat masina": 1.2,
    "lat pulldown": 1.2,
    "veslanje": 1.2,
    "seated row": 1.2,
    "barbell row": 1.3,
    "bent over row": 1.3,
    "deadlift": 1.5,
    "mrtvo dizanje": 1.5,

    // Ramena
    "shoulder press": 1.2,
    "potisak za ramena": 1.2,
    "military press": 1.3,
    "lateral raises": 0.9,
    "lateral raise": 0.9,
    "odrucenje": 0.9,
    "predrucenje": 0.9,

    // Ruke
    "biceps curl": 0.9,
    "biceps pregib": 0.9,
    "hammer curl": 0.9,
    "triceps pushdown": 0.9,
    "triceps sajla": 0.9,
    "triceps extension": 0.9,
    "propadanja": 1.2,
    "dips": 1.2,

    // Noge
    "leg press": 1.3,
    "cucanj": 1.2,
    "cucnjevi": 1.2,
    "squat": 1.2,
    "squats": 1.2,
    "leg extension": 0.9,
    "ekstenzija nogu": 0.9,
    "leg curl": 0.9,
    "pregib nogu": 0.9,
    "lunges": 1.0,
    "iskoraci": 1.0,
    "calf raises": 0.7,
    "listovi": 0.7,

    // Ostale vezbe
    "burpees": 1.5,
    "jumping jacks": 1.5,
    "mountain climbers": 1.2,
    "plank": 0.7,
    "izdrzaj": 0.7,
    "crunches": 0.7,
    "trbusnjaci": 0.7,
    "leg raises": 0.7
};

    if (!Array.isArray(otherExercises)) {
        return null;
    }

    // Ukupan ponderisani broj ponavljanja
    let totalVolume =
        push * 1.0 +
        pull * 1.5 +
        squats * 1.2 +
        abs * 0.6;

    for (const exercise of otherExercises) {
        const name = normalizeExerciseName(exercise.exercise);
        const reps = Number(exercise.repetitions);

        if (!name) continue;

        if (!Number.isFinite(reps) || reps < 0) {
            return null;
        }

        const factor = exerciseFactors[name] ?? 1.0;

        totalVolume += reps * factor;
    }

    // Aktivno vreme treninga
    const activeTime = duration - restTime;

    if (activeTime <= 0 && totalVolume > 0) {
        return null;
    }

    // Gustina treninga: ponderisana ponavljanja po aktivnom minutu
    const density = activeTime > 0
        ? totalVolume / activeTime
        : 0;

    // Intenzitet prema gustini treninga
    let intensity;
    let activeMET;

    if (density < 2) {
        intensity = "Light";
        activeMET = 3.5;
    } else if (density < 4) {
        intensity = "Moderate";
        activeMET = 5.0;
    } else if (density < 6) {
        intensity = "Vigorous";
        activeMET = 6.0;
    } else {
        intensity = "Very Vigorous";
        activeMET = 8.0;
    }

    // Osnovna procena potrošnje prema obimu vežbi
const baseCalories = totalVolume * weight * 0.006;

const referenceDensity = 3;

const intensityFactor = Math.min(
    1.8,
    1 + 0.2 * Math.log1p(density / referenceDensity)
);

const activeCalories = baseCalories * intensityFactor;

    
// // Aktivne kalorije
// const activeCalories =
//     baseCalories * intensityFactor;

    // Kalorije tokom odmora
    const REST_MET = 1.3;

    const restCalories =
        (REST_MET * 3.5 * weight / 200) * restTime;

    const totalCalories =
        activeCalories + restCalories;

    return {
        calories: Math.round(totalCalories),
        activeCalories: Math.round(activeCalories),
        restCalories: Math.round(restCalories),
        activeTime,
        restTime,
        intensity,
        met: activeMET,
        restMET: REST_MET,
        totalVolume: Math.round(totalVolume * 10) / 10,
        density: Math.round(density * 100) / 100
    };
}

// Dodavanje kalorija za jedan validan GPS interval
function updateCalories(speedKmh, durationSeconds) {
    if (userWeightKg === null) return totalCalories;

    totalCalories += calculateCalories(speedKmh, durationSeconds);

    const caloriesElement =
        document.getElementById("caloriesValue");

    if (caloriesElement) {
        caloriesElement.textContent = totalCalories.toFixed(1);
    }

    return totalCalories;
}

// Reset kalorija
function resetCalories() {
    totalCalories = 0;

    const caloriesElement =
        document.getElementById("caloriesValue");

    if (caloriesElement) {
        caloriesElement.textContent = "0.0";
    }
}

// Učitavanje težine pri pokretanju aplikacije
const weightReady = loadUserWeight().catch(error => {
    console.error("Calories initialization failed:", error);
    userWeightKg = null;
});

// Dostupnost funkcija iz index.html GPS skripte
window.kvFitWeightReady = weightReady;

window.kvFitUpdateCalories = updateCalories;
window.kvFitResetCalories = resetCalories;

window.kvFitGetCalories = function () {
    return totalCalories;
};


if (typeof window.startPromoMusic === "function") {
    window.startPromoMusic();
}

let retrievingTrainings = false;

// // =================== SUPABASE USER UUID ===================

// let authenticatedUserUUID = session.user.id;

// supabase.auth.onAuthStateChange((event, newSession) => {
//     authenticatedUserUUID = newSession?.user?.id ?? null;
// });

// window.getUserUUID = function () {
//     if (!authenticatedUserUUID) {
//         throw new Error("KV Fit: No authenticated user UUID.");
//     }

//     return authenticatedUserUUID;
// };

// console.log("SUPABASE USER UUID:", getUserUUID());



// =================== KV FIT LOGOUT ===================

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {

        logoutButton.disabled = true;
        logoutButton.textContent = "Logging out...";

        const { error } = await supabase.auth.signOut();

        if (error) {
            console.error("Logout failed:", error);

            alert("Logout failed. Please try again.");

            logoutButton.disabled = false;
            logoutButton.textContent = "↪ Logout";

            return;
        }

        window.location.href = "/login.html";
    });
}


let serverWokenUp = false;

async function wakeUpServer() {
  if (serverWokenUp) return;

  try {
    console.log("🔥 Waking up server...");

    await fetch("https://betaversionwebsite.onrender.com/", {
      method: "GET",
      cache: "no-store"
    });

    serverWokenUp = true;
    console.log("✅ Server is awake");
  } catch (err) {
    console.log("⚠️ Wake up failed:", err);
  }
}

// =================== ELEMENT REFERENCES =====================
const musicPlayer = document.getElementById("checkboxMusicPlayer");
const checkboxRoot = document.getElementById("checkboxRoot");
const audioContainer = document.getElementById("audioContainer");
const newNextAndPreviousButtons = document.getElementById("newNextAndPreviousButtons");
const songNameAndArtist = document.getElementById("songNameAndArtist");
const retrieveMyTrainingsButton = document.getElementById("retrieveMyTrainingsButton");
const retrieveMyRoutesButton = document.getElementById("retrieveMyRoutesButton");
const stopwatchDiv = document.getElementById("StopwatchOptions");
const timerDiv = document.getElementById("TimerOptions");
const input = document.getElementById("input");

const startRouteButton = document.getElementById("startRouteButton");
const stopRouteButton = document.getElementById("stopRouteButton");
const fetchNearbyRoutesButton = document.getElementById("fetchNearbyRoutesButton");
const fetchNearbyTrainingsButton = document.getElementById("fetchNearbyTrainingsButton");
const addTrainingButton = document.getElementById("fetchAddTrainingButton");
const addTrainingPopup = document.getElementById("addTrainingPopup");
const playListBtn = document.querySelector('.addPlaylistButton');

const Root = document.getElementById("map-content");
const Map = document.getElementById("map");
const mapContent = document.getElementById("map-content");

const distance = document.getElementById("distance");
const speed = document.getElementById("speed");

const stopwatch = document.getElementById("stopwatch");
const timer = document.getElementById("timer");
const start = document.getElementById("start");
const stop = document.getElementById("stop");
const reset = document.getElementById("reset");

const secondHand = document.getElementById('secondHand');
const languageSelect = document.getElementById("languageSelect");

let stopwatchTriggered = false;
let timerTriggered = false;
let hours = 0, minutes = 0, seconds = 0;
let rotationDegree = 0;
let myInterval;
let selectedPolyline = null;

// let map = null;
// let userMarker = null;
// let routingControl = null;
// let map;

let routingControl;
let currentLocationMarker;
let polyline;
let userMarker;


function createMap(lat, lng) {

  console.log("CREATE MAP POZVAN", lat, lng);
    if (map) {
        map.remove();
        map = null;
    }


  
    window.map = L.map("map").setView([lat, lng], 15);

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap"
    }).addTo(map);

    userMarker = L.marker([lat, lng]).addTo(map);

    setTimeout(() => {
        map.invalidateSize();

        // inicijalno prazni waypoints
        routingControl = L.Routing.control({
            waypoints: [
    L.latLng(lat, lng),
    L.latLng(lat + 0.001, lng + 0.001)
],
            routeWhileDragging: true,
            show: false,
            createMarker: () => null
        }).addTo(map);

    }, 300);
}


// TRAINING DETAILS - CALORIES DISPLAY
function displayTrainingCalories(training) {
    const calculateBtn = document.getElementById("calculateTrainingCaloriesBtn");
    const caloriesResult = document.getElementById("trainingCaloriesResult");


    // Calculate Calories is always disabled in Training Details
    if (calculateBtn) {
        calculateBtn.disabled = true;
    }

    // Display saved calories only
    if (!caloriesResult) return;

    const calories = Number(training?.calories);

    if (Number.isFinite(calories) && calories > 0) {
        caloriesResult.textContent =
            `Estimated Calories: ${Math.round(calories)} kcal`;
        caloriesResult.style.display = "block";
    } else {
        caloriesResult.textContent = "";
        caloriesResult.style.display = "none";
    }
}

function updateUserLocation(centerMap = false) {
    if (!map) return;

    navigator.geolocation.getCurrentPosition(
        (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;

            if (userMarker) {
                userMarker.setLatLng([lat, lng]);
            } else {
                userMarker = L.marker([lat, lng]).addTo(map);
            }

            if (centerMap) {
                map.setView([lat, lng], map.getZoom());
            }

            // if (routingControl) {
            //     const waypoints = routingControl.getWaypoints();
            //     waypoints[0] = L.latLng(lat, lng);
            //     routingControl.setWaypoints(waypoints);
            // }
        },
        () => {
            // fallback Ruma
            if (centerMap) {
                map.setView([45.0483, 19.8361], 13);
            }
        }
    );
}

function initMap() {
    console.log("INIT MAP");

    const mapContainer = document.getElementById("map");
    if (!mapContainer) return;

    navigator.geolocation.getCurrentPosition(
        (position) => {
            const lat = position.coords.latitude;
            const lng = position.coords.longitude;

            console.log("GPS LOCATION:", lat, lng);

            if (map) {
                map.setView([lat, lng], 15);
                updateUserLocation();
            } else {
                createMap(lat, lng);
            }
        },
        () => {
            // fallback Ruma
            if (!map) {
                createMap(45.0483, 19.8361);
            }
        },
        {
            enableHighAccuracy: true,
            timeout: 13000,
            maximumAge: 0
        }
    );
}

// document.addEventListener("DOMContentLoaded", initMap);

// window.addEventListener("load", async () => {
//   await wakeUpServer();
// });

window.addEventListener("load", () => {
  setTimeout(wakeUpServer, 1000);
});

// Dole u javascript.js
// ===============================
// OFFLINE ROUTE SYNC
// ===============================
async function syncOfflineRoutes() {

    const offlineRoutes = JSON.parse(
        localStorage.getItem("offlineRoutes") || "[]"
    );

    if (offlineRoutes.length === 0) return;

    // Get current Supabase session
    const { data: { session: currentSession }, error } =
        await supabase.auth.getSession();

    if (error || !currentSession) {
        console.error("❌ Cannot sync routes: No active session.");
        return;
    }

    offlineRoutes.forEach(route => {

        fetch('https://betaversionwebsite.onrender.com/api/save-run', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${currentSession.access_token}`
            },
            body: JSON.stringify(route)
        })
        .then(res => {
            if (!res.ok) throw new Error("Server responded " + res.status);
            return res.json();
        })
        .then(() => {
            console.log("✅ Offline route synced:", route);
        })
        .catch(err => {
            console.error("❌ Failed to sync offline route:", err);
        });

    });

    localStorage.removeItem("offlineRoutes");
}

// Kada korisnik ponovo bude online
window.addEventListener('online', () => {
    console.log("🌐 Back online! Syncing offline routes...");
    syncOfflineRoutes();
});



// =================== TRANSLATIONS ===================
const translations = {
  en: {
    noNearbyRoutes: "No nearby routes found.",
    noNearbyTrainings: "No trainings found nearby.",
    couldNotGetLocation: "Could not get location: ",
    distance: "Distance:",
    calories: "Calories:",
    speed: "Speed:",
    time: "Time:",
    routeName: "Route Name",
    unknownUser: "Unknown User",    
    routeDetailsTitle: "Route Details",
    pushUps: "PushUps",
    pullUps: "PullUps",
        routeDetailsPopup: {
      title: "Route Details",
      close: "Close"
    },
  addMusicPopup: {
  title: "Add Music",
  close: "Close",
  addPlaylist: "Add Playlist",
  addRadio: "Add Radio"
},
    addRadioPopup: {
      title: "Choose Radio",
      close: "Close"
    },
    sitUps: "SitUps",
     username: "Username",
    duration: "Duration",
    unnamedTraining: "Unnamed Training",
    unnamedRoute: "Unnamed",
    stopwatchLabel: "Stopwatch",
    timerLabel: "Timer",
    addTrainingPopupLabels: {
      pushUps: "PushUps",
      pullUps: "PullUps",
      sitUps: "SitUps",
      duration: "Duration",
      trainingName: "Training Name"
    }
  },
  sr: {
    noNearbyRoutes: "Nema ruta u blizini.",
    noNearbyTrainings: "Nema treninga u blizini.",
    couldNotGetLocation: "Ne mogu da dobijem lokaciju: ",
    distance: "Rastojanje:",
    calories: "Kalorije:",  
    speed: "Brzina:",
    time: "Vreme",
       routeDetailsPopup: {
      title: "Detalji rute",
      close: "Zatvori"
    },
   addMusicPopup: {
  title: "Dodaj muziku",
  close: "Zatvori",
  addPlaylist: "Dodaj plejlistu",
  addRadio: "Dodaj radio"
},
    addRadioPopup: {
      title: "Izaberi radio",
      close: "Zatvori"
    },
    routeName: "Naziv rute",
    unknownUser: "Nepoznat korisnik",
    username: "Korisničko ime",
     routeDetailsTitle: "Detalji rute",
    pushUps: "Sklekovi",
    pullUps: "Zgibovi",
    sitUps: "Trbušnjaci",
    duration: "Trajanje",
    unnamedTraining: "Neimenovani trening",
    unnamedRoute: "Neimenovana ruta",
    stopwatchLabel: "Štoperica",
    timerLabel: "Tajmer",
    addTrainingPopupLabels: {
      pushUps: "Sklekovi",
      pullUps: "Zgibovi",
      sitUps: "Trbušnjaci",
      duration: "Trajanje",
      trainingName: "Naziv treninga"
    }
  }
};

// =================== RETRIEVE TRANSLATIONS ===================

translations.en.retrieve = {
  routes: "Retrieve Routes",
  trainings: "Retrieve Trainings",
    allRoutes: "Retrieve All Routes",
  myRoutes: "Retrieve My Routes",
  allTrainings: "Retrieve All Trainings",
  myTrainings: "Retrieve My Trainings"
};

translations.sr.retrieve = {
   routes: "Povuci rute",
  trainings: "Povuci treninge",
  allRoutes: "Povuci sve rute",
  myRoutes: "Povuci moje rute",
  allTrainings: "Povuci sve treninge",
  myTrainings: "Povuci moje treninge"
};

// =================== YOUTUBE POPUP TRANSLATIONS ===================
translations.en.youtubePopup = {
  title: "Add YouTube Song",
  placeholder: "Paste your YouTube link or type a song name",
  save: "Save",
  cancel: "Cancel",
  openButton: "Add Playlist" 
};

translations.sr.youtubePopup = {
  title: "Dodaj YouTube pesmu",
  placeholder: "Nalepi YouTube link ili unesi naziv pesme",
  save: "Sačuvaj",
  cancel: "Otkaži",
  openButton: "Dodaj plejlistu"
};


// =================== DODAJ FEEDBACK U POSTOJEĆI TRANSLATIONS ===================
translations.en.feedback = {
  title: "Send Feedback - Share your idea",
  placeholder: "Write your message...",
  send: "Send",
  shareLink: "Share Link",
  linkCopied: "App link copied!",
  cancel: "Cancel",
  button: "Feedback"
};

translations.sr.feedback = {
  title: "Podeli svoje mišljenje – dodaj svoju ideju",
  placeholder: "Napiši svoju poruku...",
  shareLink: "Podeli link",
  linkCopied: "Link aplikacije je kopiran!",
  send: "Pošalji",
  cancel: "Zatvori",
  button: "Feedback"
};

// =================== UPDATE YOUTUBE POPUP LANGUAGE ===================
function updateYoutubePopupLanguage() {
  const t = translations[currentLanguage]?.youtubePopup;
  if (!t) return;

  // Popup
  const popup = document.getElementById("addPlaylistPopup");
  if (!popup) return;

  // Naslov (H2, ne H3)
  const title = popup.querySelector(".h2Youtube");

  // Input
  const input = document.getElementById("youtubeInput");

  // Dugmad u popup-u
  const saveBtn = document.getElementById("saveYoutubeBtn");
  const cancelBtn = document.getElementById("cancelYoutubeBtn");

  // Dugme koje otvara popup
  const openPopupBtn = document.getElementById("fetchCustomPlaylistButton");



  

  if (title) title.innerText = t.title;
  if (input) input.placeholder = t.placeholder;
  if (saveBtn) saveBtn.innerText = t.save;
  if (cancelBtn) cancelBtn.innerText = t.cancel;
if (openPopupBtn) {
  openPopupBtn.innerText = currentLanguage === "en"
    ? "Add Music"
    : "Dodaj muziku";
}
}

let currentLanguage = localStorage.getItem("selectedLanguage") || "en";
languageSelect.value = currentLanguage;

// =================== UPDATE FEEDBACK POPUP ===================
function updateFeedbackPopupLanguage() {

  const firstNameInput = document.getElementById("firstName");
const lastNameInput = document.getElementById("lastName");
  
  const t = translations[currentLanguage].feedback;
  if (!t) return;

  // Naslov i textarea dugmad
  feedbackPopup.querySelector("h3").innerText = t.title;
  feedbackText.placeholder = t.placeholder;
  sendFeedbackBtn.innerText = t.send;
    const shareButton = document.getElementById("shareAppLinkBtn");

if (shareButton) {
    shareButton.innerText = t.shareLink;
}
  closeFeedbackBtn.innerText = t.cancel;
  openFeedbackBtn.innerText = t.button;

  // ⬅ DODAJEMO PREVOD ZA FIRST NAME I LAST NAME
  const firstNameLabel = feedbackPopup.querySelector('label[for="firstName"]');
  const lastNameLabel = feedbackPopup.querySelector('label[for="lastName"]');

  if (currentLanguage === "sr") {
    firstNameLabel.innerText = "Ime";
    firstNameInput.placeholder = "Ime";

    lastNameLabel.innerText = "Prezime";
    lastNameInput.placeholder = "Prezime";
  } else {
    firstNameLabel.innerText = "First Name";
    firstNameInput.placeholder = "First Name";

    lastNameLabel.innerText = "Last Name";
    lastNameInput.placeholder = "Last Name";
  }
}


// // Pozovi odmah kada se stranica učita
// updateFeedbackPopupLanguage();

// // Kada korisnik promeni jezik
// languageSelect.addEventListener("change", (e) => {
//   currentLanguage = e.target.value;
//   localStorage.setItem("selectedLanguage", currentLanguage);

//   updateInterfaceLanguage();
//   updateTrainingPopupLanguage(currentLanguage);
//   updateRouteMarkersLanguage(currentLanguage);
//   updateTrainingMarkersLanguage(currentLanguage);

//   updateFeedbackPopupLanguage(); // ⬅ samo ovo dodaješ
//     updateYoutubePopupLanguage(); 
// });



// =================== LANGUAGE DROPDOWN ===================
languageSelect.addEventListener("change", (e) => {
  currentLanguage = e.target.value;
  localStorage.setItem("selectedLanguage", currentLanguage);
  updateInterfaceLanguage();
  updateTrainingPopupLanguage(currentLanguage);
  updateRouteMarkersLanguage(currentLanguage);
  updateTrainingMarkersLanguage(currentLanguage);
  updateFeedbackPopupLanguage()
   updateYoutubePopupLanguage(); 

const routeDetailsPopup =
      document.getElementById("routeDetailsPopup");

if (
    routeDetailsPopup &&
    routeDetailsPopup.style.display !== "none" &&
    currentRouteForDetails
) {
    updateRouteDetailsLanguage();
}
  
});

// =================== UPDATE UI LANGUAGE ===================
function updateInterfaceLanguage() {
  distance.innerText = translations[currentLanguage].distance;
  speed.innerText = translations[currentLanguage].speed;

  stopwatch.innerText = translations[currentLanguage].stopwatchLabel;
  timer.innerText = translations[currentLanguage].timerLabel;

  input.placeholder = currentLanguage === "en" ? "HH:MM:SS" : "SS:MM:HH";

      const caloriesLabel = document.querySelector("#calories strong");

  if (caloriesLabel) {
    caloriesLabel.textContent = translations[currentLanguage].calories;
  }

  startRouteButton.innerText = currentLanguage === "en" ? "Start Route" : "Pokreni rutu";
  stopRouteButton.innerText = currentLanguage === "en" ? "Stop Route" : "Zaustavi rutu";
  fetchNearbyRoutesButton.innerText = currentLanguage === "en" ? "Fetch Nearby Routes" : "Prikaži rute u blizini";
  fetchNearbyTrainingsButton.innerText = currentLanguage === "en" ? "Fetch Nearby Trainings" : "Prikaži treninge u blizini";
  addTrainingButton.innerText = currentLanguage === "en" ? "Add Training" : "Dodaj trening";

  const popupTitle = addTrainingPopup.querySelector(".popup-title");
  if (popupTitle) popupTitle.innerText = currentLanguage === "en" ? "Add New Training" : "Dodaj novi trening";

  const popupLabels = addTrainingPopup.querySelectorAll(".popup-label");
  popupLabels.forEach(label => {
    const key = label.dataset.labelKey;
    if (key && translations[currentLanguage].addTrainingPopupLabels[key]) {
      label.innerText = translations[currentLanguage].addTrainingPopupLabels[key];
    }
  });

  const retrieveRoutesTitle = retrieveRoutesPopup.querySelector(".retrievePopupTitle");
const retrieveTrainingsTitle = retrieveTrainingsPopup.querySelector(".retrievePopupTitle");

if (retrieveRoutesTitle) {
  retrieveRoutesTitle.innerText = translations[currentLanguage].retrieve.routes;
}

if (retrieveTrainingsTitle) {
  retrieveTrainingsTitle.innerText = translations[currentLanguage].retrieve.trainings;
}
retrieveAllRoutesButton.innerText =
  translations[currentLanguage].retrieve.allRoutes;

retrieveMyRoutesButton.innerText =
  translations[currentLanguage].retrieve.myRoutes;

retrieveAllTrainingsButton.innerText =
  translations[currentLanguage].retrieve.allTrainings;

retrieveMyTrainingsButton.innerText =
  translations[currentLanguage].retrieve.myTrainings;


  // =================== ROUTE DETAILS, ADD MUSIC & RADIO TRANSLATIONS ===================
  const routeDetailsTitle = document.querySelector("#detailsRouteName");
  if (routeDetailsTitle) {
    routeDetailsTitle.textContent =
      translations[currentLanguage].routeDetailsPopup.title;
  }

  const routeDetailsClose = document.querySelector("#routeDetailsCloseLink");
  if (routeDetailsClose) {
    routeDetailsClose.textContent =
      translations[currentLanguage].routeDetailsPopup.close;
  }

  const addMusicTitle = document.querySelector("#addMusicPopup .h2Youtube");
  if (addMusicTitle) {
    addMusicTitle.textContent =
      translations[currentLanguage].addMusicPopup.title;
  }

  const addMusicClose = document.querySelector("#closeAddMusicPopupLink");
  if (addMusicClose) {
    addMusicClose.textContent =
      translations[currentLanguage].addMusicPopup.close;
  }

  // Add Radio
  const addRadioTitle = document.querySelector("#radioPopup .radioHeader h2");
  if (addRadioTitle) {
    addRadioTitle.textContent =
      translations[currentLanguage].addRadioPopup.title;
  }

  const addRadioClose = document.getElementById("closeRadioPopupBottom");
  if (addRadioClose) {
    addRadioClose.textContent =
      translations[currentLanguage].addRadioPopup.close;
  }
  
  const addPlaylistButton = document.querySelector("#addPlaylistChoice");
  if (addPlaylistButton) {
    addPlaylistButton.lastChild.textContent =
      currentLanguage === "en" ? " Add Playlist" : " Dodaj plejlistu";
  }

  const addRadioButton = document.querySelector("#addRadioChoice");
  if (addRadioButton) {
    addRadioButton.lastChild.textContent =
      currentLanguage === "en" ? " Add Radio" : " Dodaj radio";
  }

    updateOtherExercisesLanguage();
    
}

function updateOtherExercisesLanguage() {

    const t = trainingTranslations[currentLanguage];
    if (!t) return;

    // Prvi Other Exercise u Add Training popupu
  const mainOtherExercise = document.querySelector(
    '#otherExercisesContainer'
)?.previousElementSibling;

if (mainOtherExercise) {
    mainOtherExercise.textContent =
        currentLanguage === "en" ? "Other Exercises:" : "Ostale vežbe:";
}

    // Drugi Other Exercises popup
    const popup = document.getElementById("otherExercisesPopup");
    if (!popup) return;

    const title = popup.querySelector("h2, h3");
    if (title) title.textContent = t.otherExercisesTitle;

    const closeButton = document.getElementById("closeOtherExercisesPopup");
    if (closeButton) closeButton.textContent = t.closeOtherExercises;

    const closeLink = document.getElementById("closeOtherExercisesPopupLink");
    if (closeLink) closeLink.textContent = t.closeOtherExercises;

    const addButton = document.getElementById("popupAddOtherExerciseBtn");
    if (addButton) addButton.textContent = t.addOtherExerciseButton;

    popup.querySelectorAll(".otherExerciseName").forEach(input => {
        input.placeholder = t.exercisePlaceholder;
    });

    popup.querySelectorAll(".otherExerciseReps").forEach(input => {
        input.placeholder = t.repetitionsPlaceholder;
    });
}

// =================== TRAINING POPUP TRANSLATIONS ===================
const trainingTranslations = {
  en: {
    addTrainingButton: "Add Training",
    trainingNameLabel: "Training Name",
    trainingDetailsTitle: "Training Details",
    userNameLabel: "User Name",
    pushUpsLabel: "Push Ups",
    pullUpsLabel: "Pull Ups",
    sitUpsLabel: "Sit Ups",
    absCountLabel: "Abs",
    durationLabel: "Duration (min)",
      calculateCaloriesButton: "Calculate Calories",
estimatedCalories: "Estimated Calories",
restTimeTitle: "Rest Time",
restTimeLabel: "Rest Time (minutes):",
calculateButton: "Calculate",
closeOtherExercises: "Close",

    otherExerciseLabel: "Other Exercise",
    otherExercisesTitle: "Other Exercises",
    exercisePlaceholder: "Exercise",
    repetitionsPlaceholder: "Repetitions",
    addOtherExerciseButton: "+ Add",

    saveButton: "Save",
    cancelButton: "X"
  },

  sr: {
    addTrainingButton: "Dodaj trening",
    trainingNameLabel: "Naziv treninga",
    trainingDetailsTitle: "Detalji treninga",
    userNameLabel: "Ime korisnika",
    pushUpsLabel: "Sklekovi",
    pullUpsLabel: "Zgibovi",
    sitUpsLabel: "Čučnjevi",
    absCountLabel: "Trbušnjaci",
    durationLabel: "Trajanje (min)",
      calculateCaloriesButton: "Izračunaj kalorije",
estimatedCalories: "Procena kalorija",
restTimeTitle: "Vreme odmora",
restTimeLabel: "Vreme odmora (minuta):",
calculateButton: "Izračunaj",
closeOtherExercises: "Zatvori",
    otherExerciseLabel: "Ostale vežbe",
    otherExercisesTitle: "Ostale vežbe",
    exercisePlaceholder: "Vežba",
    repetitionsPlaceholder: "Ponavljanja",
    addOtherExerciseButton: "+ Dodaj",

    saveButton: "Sačuvaj",
    cancelButton: "X"
  }
};

function updateTrainingPopupLanguage(lang) {
  const t = trainingTranslations[lang];

  if (!t) {
    console.error("Training translations not found:", lang);
    return;
  }

  const setText = (selector, value) => {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  };

  // MAIN ADD TRAINING POPUP
    // CALORIES AND REST TIME
setText("#calculateTrainingCaloriesBtn", t.calculateCaloriesButton);

const caloriesResult = document.getElementById("trainingCaloriesResult");

if (caloriesResult && caloriesResult.style.display !== "none") {
    const match = caloriesResult.textContent.match(/(\d+)\s*kcal/i);

    if (match) {
        caloriesResult.textContent = t.estimatedCalories + ": " + match[1] + " kcal";
    }
}

setText("#restTimeCaloriesPopup h2", t.restTimeTitle);
setText('label[for="restTimeInput"]', t.restTimeLabel);
setText("#confirmTrainingCaloriesBtn", t.calculateButton);
  setText("#fetchAddTrainingButton", t.addTrainingButton);
  setText('label[for="trainingName"]', t.trainingNameLabel);
  setText('label[for="userName"]', t.userNameLabel);
  setText('label[for="pushUps"]', t.pushUpsLabel);
  setText('label[for="pullUps"]', t.pullUpsLabel);
  setText('label[for="sitUps"]', t.sitUpsLabel);
  setText('label[for="absCount"]', t.absCountLabel);
  setText('label[for="duration"]', t.durationLabel);
  setText('label[for="otherExercise"]', t.otherExerciseLabel);

  setText(".saveButtonTraining", t.saveButton);
  setText(".cancelButtonTraining", t.cancelButton);

  // OTHER EXERCISES POPUP
  const otherPopup = document.getElementById("otherExercisesPopup");

  if (otherPopup) {
    const title = otherPopup.querySelector("h2, h3");

    if (title) {
      title.textContent = t.otherExercisesTitle;
    }

      const closeButton = document.getElementById("closeOtherExercisesPopup");

if (closeButton) {
    closeButton.textContent = t.closeOtherExercises;
}

const closeLink = document.getElementById("closeOtherExercisesPopupLink");

if (closeLink) {
    closeLink.textContent = t.closeOtherExercises;
}

    const exerciseInputs =
      otherPopup.querySelectorAll(".otherExerciseName");

    exerciseInputs.forEach(input => {
      input.placeholder = t.exercisePlaceholder;
    });

    const repetitionInputs =
      otherPopup.querySelectorAll(".otherExerciseReps");

    repetitionInputs.forEach(input => {
      input.placeholder = t.repetitionsPlaceholder;
    });

    const addButton =
      document.getElementById("popupAddOtherExerciseBtn");

    if (addButton) {
      addButton.textContent = t.addOtherExerciseButton;
    }
  }

  // TRAINING POPUP TITLE
  const title = document.getElementById("trainingPopupTitle");

  if (title) {
    title.textContent = trainingPopupMode === "view"
      ? t.trainingDetailsTitle
      : t.addTrainingButton;
  }
}

// =================== STOPWATCH LOGIC ===================
stopwatch.addEventListener('click', () => {
  stopwatchTriggered = true;
  timerTriggered = false;
  stopwatchDiv.style.display = "inline-flex";
  timerDiv.style.display = "none";
});

timer.addEventListener('click', () => {
  stopwatchTriggered = false;
  timerTriggered = true;
  stopwatchDiv.style.display = "none";
  timerDiv.style.display = "inline-flex";
  input.value = formatTime(hours) + ":" + formatTime(minutes) + ":" + formatTime(seconds % 60);
});

let timerInterval;  // globalno za kontrolu intervala

function setInterval1Timer() {
    // Uzmi vrednost iz input polja
    const inputValue = document.getElementById('input').value.trim(); // format HH:MM:SS
    const parts = inputValue.split(':');

    if (parts.length !== 3) {
        alert("Format mora biti HH:MM:SS");
        return;
    }

    let hours = parseInt(parts[0], 10);
    let minutes = parseInt(parts[1], 10);
    let seconds = parseInt(parts[2], 10);

    // Zaustavi prethodni interval ako postoji
    if (timerInterval) clearInterval(timerInterval);

    timerInterval = setInterval(() => {
        if (seconds > 0) {
            seconds--;
        } else {
            if (minutes > 0) {
                minutes--;
                seconds = 59;
            } else {
                if (hours > 0) {
                    hours--;
                    minutes = 59;
                    seconds = 59;
                } else {
                    clearInterval(timerInterval);
                   

                    // Pusti audio pesmu
                    const alarmAudio = document.getElementById('audio1');
                    if (alarmAudio) {
                        alarmAudio.currentTime = 0; // Vrati na početak
                        alarmAudio.play();           // Pusti pesmu
                    }

                    return;
                }
            }
        }

        // Formatiranje sa vodećim nulama
        const hStr = hours.toString().padStart(2, '0');
        const mStr = minutes.toString().padStart(2, '0');
        const sStr = seconds.toString().padStart(2, '0');

        document.getElementById('input').value = `${hStr}:${mStr}:${sStr}`;
    }, 1000);
}

// Funkcija za zaustavljanje tajmera
function myStopTimer() {
    clearInterval(timerInterval);
}

// Funkcija za resetovanje tajmera
function resetFunction() {
    clearInterval(timerInterval);
    document.getElementById('input').value = "00:00:00";
}


function setInterval1Stopwatch() {
  myInterval = setInterval(myTimer, 1000);
}

function myTimer() {
  seconds++;
  minutes = Math.floor(seconds / 60);
  hours = Math.floor(minutes / 60);
  rotationDegree = (rotationDegree + 6) % 360;
  secondHand.style.transform = `rotate(${rotationDegree}deg)`;
  input.value = formatTime(hours) + ":" + formatTime(minutes) + ":" + formatTime(seconds % 60);
}

function formatTime(time) {
  return time < 10 ? "0" + time : time;
}

function myStopStopwatch() {
  clearInterval(myInterval);
  myInterval = null;
  secondHand.style.transition = "transform 1s ease";
  secondHand.style.transform = `rotate(${rotationDegree}deg)`;
}

function resetFunctionStopwatch() {
  input.value = "00:00:00";
  seconds = minutes = hours = rotationDegree = 0;
  secondHand.style.transition = "none";
  secondHand.style.transform = "rotate(0deg)";
  secondHand.style.animation = "none";
}

start.addEventListener('click', () => {
  if (!myInterval) {
    setInterval1Stopwatch();
    secondHand.style.transition = "transform 1s linear";
    secondHand.style.animation = "rotateSecond 60s infinite linear";
  }
});

stop.addEventListener('click', () => {
  myStopStopwatch();
});

reset.addEventListener('click', () => {
  resetFunctionStopwatch();
});

// =================== MUSIC PLAYER TOGGLE ===================
musicPlayer.addEventListener('click', () => {
  const visible = !musicPlayer.checked;
  audioContainer.style.display = visible ? "block" : "none";
  newNextAndPreviousButtons.style.display = visible ? "flex" : "none";
  songNameAndArtist.style.display = visible ? "grid" : "none";
});

// =================== MAP VISIBILITY TOGGLE ===================
checkboxRoot.addEventListener('click', () => {
  if (checkboxRoot.checked) {
    Root.style.display = "none";
    distance.style.display = "none";
    speed.style.display = "none";
  } else {
    Root.style.display = "block";
    distance.style.display = "block";
    speed.style.display = "block";

    // ⬅ OVDE je ključno: obavesti Leaflet da ponovo meri dimenzije
    setTimeout(() => {
      if (map) map.invalidateSize();
    }, 300); // mali delay da DOM završi render
  }

  const pointer = checkboxRoot.checked ? "none" : "auto";
  Map.style.pointerEvents = pointer;
  startRouteButton.style.display = checkboxRoot.checked ? "none" : "block";
  stopRouteButton.style.display = checkboxRoot.checked ? "none" : "block";
  fetchNearbyRoutesButton.style.display = checkboxRoot.checked ? "none" : "block";
  fetchNearbyTrainingsButton.style.display = checkboxRoot.checked ? "none" : "block";
  addTrainingButton.style.display = checkboxRoot.checked ? "none" : "block";
  playListBtn.style.display = checkboxRoot.checked ? "none" : "block";
});
window.addEventListener('load', () => {

  setTimeout(() => {

    // 1️⃣ Pokreni mapu
    // initMap();

    // 2️⃣ Siguran checkbox toggle (ako postoji)
    if (checkboxRoot) {
      checkboxRoot.dispatchEvent(new Event('click'));
    }

    // 3️⃣ Stabilan Leaflet resize (posle rendera)
    setTimeout(() => {
      if (window.map) {
        window.map.invalidateSize();
      }
    }, 400);

  }, 2800);

});
// =================== ICON DEFINITIONS ===================
const runnerIcon = L.icon({
  iconUrl: '/images/dynamic-route-marker.png',
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40]
});

const dumbbellIcon = L.icon({
  iconUrl: 'https://img.icons8.com/ios/50/dumbbell.png',
  iconSize: [40, 40],
  iconAnchor: [20, 40],
  popupAnchor: [0, -40]
});


// =================== GROUP ROUTES BY LOCATION ===================

function groupRoutesByLocation(routes, radiusMeters = 120) {

  const groups = [];

  routes.forEach(route => {

    const latlngs = JSON.parse(route.polyline).map(c =>
      L.latLng(c.lat, c.lng)
    );

    if (!latlngs.length) return;

    const latitude = latlngs[0].lat;
    const longitude = latlngs[0].lng;

    let foundGroup = null;

    for (const group of groups) {

      const distance = map.distance(
        [latitude, longitude],
        [group.latitude, group.longitude]
      );

      if (distance <= radiusMeters) {
        foundGroup = group;
        break;
      }

    }

    if (foundGroup) {

      foundGroup.routes.push(route);

      // pomeramo centar grupe
      foundGroup.latitude =
        foundGroup.routes.reduce((sum, r) => {

          const coords = JSON.parse(r.polyline);

          return sum + coords[0].lat;

        }, 0) / foundGroup.routes.length;


      foundGroup.longitude =
        foundGroup.routes.reduce((sum, r) => {

          const coords = JSON.parse(r.polyline);

          return sum + coords[0].lng;

        }, 0) / foundGroup.routes.length;

    } else {

      groups.push({

        latitude,
        longitude,

        routes: [route]

      });

    }

  });

  return groups;
}


// =================== ROUTE PAGINATION ===================

let routeCurrentPage = 1;
const routePageSize = 8;


// =================== ROUTE COUNT ICON ===================

function createRouteCountIcon(count) {

  return L.divIcon({

    className: "route-count",

    html: `
      <div class="route-count-number">
        ${count}
      </div>
    `,

    iconSize: [30, 20],
    iconAnchor: [15, -10]

  });

}


// =================== SELECT ROUTE POLYLINE ===================

function selectRoutePolyline(poly, marker = null) {

  if (window.selectedPolyline) {

    window.selectedPolyline.setStyle({

      color: 'blue',
      weight: 4,
      opacity: 0.8

    });

  }

  poly.setStyle({

    color: '#00ff88',
    weight: 6,
    opacity: 1

  });


  if (marker) {
    marker.setZIndexOffset(1000);
  }


  window.selectedPolyline = poly;

}

let currentRouteForDetails = null;

function getRoutePopupContent(route) {

  currentRouteForDetails = route;

  console.log(route);

  return `

    <b>
      ${route.username ||
        translations[currentLanguage].unknownUser}
    </b>

    <br>

    🧭 ${translations[currentLanguage].distance}:
    ${Number(route.distance).toFixed(2)} km

    <br>

    ⏱ ${translations[currentLanguage].speed}:
    ${Number(route.speed).toFixed(2)} km/h

    <br>

    ⏱ ${translations[currentLanguage].time}:
    ${(Number(route.time_seconds) / 60).toFixed(2)} min

    <br>

    🏃‍♂️
    ${route.routeName ||
      translations[currentLanguage].unnamedRoute}

    <br><br>



  `;
}

function openCurrentRouteDetails() {

  if (!currentRouteForDetails) {
    console.error("No route selected.");
    return;
  }

  openRouteDetailsPopup(currentRouteForDetails);
}

// ======================================
// KV FIT - MAP GROUP LIST MODAL
// ======================================

function openMapGroupListPopup(title, html) {

    const popup = document.getElementById("mapGroupListPopup");
    const titleElement = document.getElementById("mapGroupListTitle");
    const itemsElement = document.getElementById("mapGroupListItems");

    if (!popup || !titleElement || !itemsElement) {
        console.error("Map Group List Popup elements not found.");
        return null;
    }

    titleElement.textContent = title;
    itemsElement.innerHTML = html;

    popup.style.display = "flex";

    return itemsElement;
}


// ======================================
// ZATVARANJE MODALA
// ======================================

const closeMapGroupListButton =
    document.getElementById("closeMapGroupListPopup");

const closeMapGroupListLink =
    document.getElementById("closeMapGroupListPopupLink");

const mapGroupListPopup =
    document.getElementById("mapGroupListPopup");


function closeMapGroupList() {

    if (mapGroupListPopup) {
        mapGroupListPopup.style.display = "none";
    }
}


if (closeMapGroupListButton) {
    closeMapGroupListButton.addEventListener("click", closeMapGroupList);
}

if (closeMapGroupListLink) {

    closeMapGroupListLink.addEventListener("click", (event) => {

        event.preventDefault();
        closeMapGroupList();

    });
}

// =================== SHOW ALL ROUTES ===================

function showAllRoutes(group, marker) {

    let html = "";

    const sortedRoutes = group.routes
        .slice()
        .sort((a, b) =>
            new Date(b.created_at) -
            new Date(a.created_at)
        );

    const start =
        (routeCurrentPage - 1) * routePageSize;

    const end =
        start + routePageSize;

    sortedRoutes
        .slice(start, end)
        .forEach(route => {

            html += `
                <div
                    class="route-item"
                    data-id="${route.id}"
                    style="cursor:pointer;"
                >
                    <b>
                        ${route.routeName ||
                            translations[currentLanguage].unnamedRoute}
                    </b>

                    <br>

                    🧭
                    ${Number(route.distance).toFixed(2)} km
                </div>

                <hr>
            `;
        });

    // ================= PAGINATION =================

    const totalPages = Math.ceil(
        group.routes.length / routePageSize
    );

    if (totalPages > 1) {

        html += `<div class="pagination">`;

        for (let i = 1; i <= totalPages; i++) {

            html += `
                <button
                    class="routePageButton"
                    data-page="${i}"
                >
                    ${i}
                </button>
            `;
        }

        html += `</div>`;
    }

    // ================= OPEN KV FIT MODAL =================

    const itemsElement = openMapGroupListPopup(
        `🏃‍♂️ Sve rute (${group.routes.length})`,
        html
    );

    if (!itemsElement) return;

    // ================= PAGE BUTTONS =================

    itemsElement
        .querySelectorAll(".routePageButton")
        .forEach(button => {

            button.addEventListener("click", () => {

                routeCurrentPage =
                    Number(button.dataset.page);

                showAllRoutes(group, marker);

            });
        });

    // ================= ROUTE ITEMS =================

    itemsElement
        .querySelectorAll(".route-item")
        .forEach(item => {

            item.addEventListener("click", () => {

                const routeId = item.dataset.id;

                const route = group.routes.find(
                    r => r.id == routeId
                );

                if (!route) return;

                const polyline = route._routePolyline;

                if (polyline) {
                    selectRoutePolyline(polyline);
                }

                const coords = JSON.parse(route.polyline);

                if (coords.length) {

                    closeMapGroupList();

             const routePopup = L.popup({ className: 'routePopup' })
    .setLatLng([
        coords[0].lat,
        coords[0].lng
    ])
    .setContent(
        getRoutePopupContent(route)
    );

routePopup.once("add", () => {
    console.log("1. ROUTE POPUP ADD EVENT EXECUTED");

    const popupElement = routePopup.getElement();

    if (!popupElement) {
        console.error("POPUP ELEMENT NOT FOUND");
        return;
    }

    popupElement.addEventListener("click", (event) => {

        if (event.target.closest(".leaflet-popup-close-button")) {
            return;
        }

        console.log("2. ROUTE POPUP HANDLER EXECUTED");
        console.log("3. SELECTED ROUTE:", route);

        openRouteDetailsPopup(route);
    });
});

routePopup.openOn(map);
                }
            });
        });
}

// =================== CREATE DYNAMIC ROUTE MARKER ===================

function createRouteMarkerIcon(count) {

let size;

if (count <= 2) {
  size = 58;
} 
else if (count <= 4) {
  size = 65;
} 
else if (count <= 6) {
  size = 72;
} 
else {
  size = 79;
}

  const badgeSize = Math.round(size * 0.32);
  const fontSize = Math.round(badgeSize * 0.55);

  return L.divIcon({

    className: 'dynamic-route-marker',

    html: `
      <div
        class="route-marker-container"
        style="
          width:${size}px;
          height:${size}px;
        "
      >

        <img
          src="/images/dynamic-route-marker.png"
          class="route-marker-image"
          style="
            width:${size}px;
            height:${size}px;
          "
        >

        <div
          class="route-marker-badge"
          style="
            width:${badgeSize}px;
            height:${badgeSize}px;
            font-size:${fontSize}px;
          "
        >
          ${count}
        </div>

      </div>
    `,

    iconSize: [size, size],
    iconAnchor: [size / 2, size],
    popupAnchor: [0, -size]

  });

}
// =================== CREATE ROUTE SPIDER ===================

function createRouteSpider(group) {

    const zoom = map.getZoom();

    // =================== ONE ROUTE ===================

    if (group.routes.length === 1) {

        const route = group.routes[0];

        const marker =
            L.marker(
                [group.latitude, group.longitude],
                {
                    icon: runnerIcon
                }
            );

        marker.options.routeData = route;

        marker.options.routePolyline =
            route._routePolyline;

        marker
            .addTo(map)
            .bindPopup(
                getRoutePopupContent(route)
            );

        marker.on("popupopen", () => {

            const popupElement =
                marker.getPopup().getElement();

            if (!popupElement) return;

            popupElement.addEventListener("click", () => {

                openRouteDetailsPopup(route);

            }, { once: true });

        });

        marker.on("click", () => {

            if (route._routePolyline) {

                selectRoutePolyline(
                    route._routePolyline,
                    marker
                );

            }

        });

        window.currentRouteMarkers.push(marker);

        return;
    }


    // =================== MULTIPLE ROUTES / SPIDER ===================

    group.routes.forEach((route, index) => {

        const angle =
            (2 * Math.PI * index) /
            group.routes.length;

        let radius =
            0.00015 *
            Math.pow(2, 15 - zoom);

        radius =
            Math.max(
                0.0000375,
                Math.min(radius, 0.000825)
            );

        if (zoom >= 15) {
            radius *= 1.50;
        }

        const lat =
            group.latitude +
            Math.cos(angle) * radius;

        const lng =
            group.longitude +
            Math.sin(angle) * radius;

        const marker =
            L.marker(
                [lat, lng],
                {
                    icon: runnerIcon
                }
            );

        // ================= ROUTE DATA =================

        marker.options.routeData = route;

        marker.options.routePolyline =
            route._routePolyline;


        // ================= SMALL ROUTE POPUP =================

        marker
            .addTo(map)
            .bindPopup(
                getRoutePopupContent(route)
            );


        // ================= POPUP CLICK =================

        marker.on("popupopen", () => {

            const popupElement =
                marker.getPopup().getElement();

            if (!popupElement) return;

            popupElement.addEventListener("click", () => {

                openRouteDetailsPopup(route);

            }, { once: true });

        });


        // ================= MARKER CLICK =================

        marker.on("click", () => {

            if (route._routePolyline) {

                selectRoutePolyline(
                    route._routePolyline,
                    marker
                );

            }

            marker.openPopup();

        });


        window.currentRouteMarkers.push(marker);

    });

}

// =================== ROUTE DETAILS ===================

function openRouteDetailsPopup(route) {

    const username =
        route.username ||
        translations[currentLanguage].unknownUser;

    const speed =
        route.speed != null
            ? Number(route.speed).toFixed(2) + " km/h"
            : "-";

    const time =
        route.time_seconds != null
            ? (Number(route.time_seconds) / 60).toFixed(2) + " min"
            : route.time != null
                ? route.time
                : "-";

    const distance =
        route.distance != null
            ? Number(route.distance).toFixed(2) + " km"
            : "-";


    // ================= ROUTE DATA =================

    document.getElementById("detailsCaloriesLabel").textContent =
    translations[currentLanguage].calories;

    document.getElementById("detailsUsername").textContent =
        username;

    document.getElementById("detailsCaloriesLabel").textContent =
    translations[currentLanguage].calories;

    document.getElementById("detailsSpeed").textContent =
        speed;

    document.getElementById("detailsTime").textContent =
        time;

    document.getElementById("detailsDistance").textContent =
        distance;


    // ================= TRANSLATION =================

    document.getElementById("detailsRouteName").textContent =
        translations[currentLanguage].routeDetailsTitle;

    document.getElementById("detailsUsernameLabel").textContent =
        translations[currentLanguage].username + ":";

    document.getElementById("detailsSpeedLabel").textContent =
        translations[currentLanguage].speed;

    document.getElementById("detailsTimeLabel").textContent =
        translations[currentLanguage].time;

    document.getElementById("detailsDistanceLabel").textContent =
        translations[currentLanguage].distance;


    // ================= SHOW POPUP =================

    const popup =
        document.getElementById("routeDetailsPopup");

    popup.style.display = "block";

    popup.style.position = "fixed";

    popup.style.top = "40%";

    popup.style.left = "49%";

    popup.style.transform =
        "translate(-50%, -50%)";

    popup.style.zIndex =
        "2147483647";
}


// ================= ROUTE DETAILS CLOSE =================

document.getElementById("routeDetailsCloseButton")
    .addEventListener("click", function () {

        document.getElementById("routeDetailsPopup")
            .style.display = "none";

    });
// =================== FETCH NEARBY ROUTES ===================


async function retrieveNearbyRoutes() {
    console.log("🔥 RETRIEVE NEARBY ROUTES STARTED");
    
  let latitude, longitude;

  try {
    // pokušaj geolokaciju
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        {
          enableHighAccuracy: false,
          timeout: 30000,      // 30s
          maximumAge: 60000    // koristi keširanu lokaciju ako postoji
        }
      );
    });

    latitude = position.coords.latitude;
    longitude = position.coords.longitude;

    // zapamti poslednju validnu lokaciju
    window.lastLat = latitude;
    window.lastLng = longitude;

  } catch (geoErr) {
    console.warn("⚠️ GEO TIMEOUT → fallback location");

    // fallback ako geo pukne
    latitude = window.lastLat || 45.0142;
    longitude = window.lastLng || 19.8220;
  }

    console.log("🔥 GEO READY:", latitude, longitude);

  const radius = 35000;

  // uklanjanje starih markera
  if (window.currentRouteMarkers) {
    window.currentRouteMarkers.forEach(marker => map.removeLayer(marker));
    window.currentRouteMarkers = [];
  }

  // uklanjanje starih route polilinija
if (window.currentRouteLayers) {
  window.currentRouteLayers.forEach(layer => {

    if (map.hasLayer(layer)) {
      map.removeLayer(layer);
    }

  });

  window.currentRouteLayers = [];
}

  // 🔔 TTL trigger - bez blokiranja FETCH-a

  const url = `/api/routes-nearby?lat=${latitude}&lng=${longitude}&radius=${radius}`;

  if (navigator.serviceWorker) {

      if (navigator.serviceWorker.controller) {

          navigator.serviceWorker.controller.postMessage({
              type: "CHECK_TTL",
              url
          });

      } else {

          navigator.serviceWorker.ready.then(() => {

              navigator.serviceWorker.controller?.postMessage({
                  type: "CHECK_TTL",
                  url
              });

          }).catch(err => {
              console.warn("⚠️ SW READY ERROR:", err);
          });
      }
  }
  try {
    // ⚡ FETCH SE UVEK POZIVA → SW → TTL
        console.log("🔥 FETCH STARTED");
   const res = await fetch(url);
       console.log("🔥 FETCH RESPONSE:", res.status);
    const routes = await res.json();
     
      console.log("🔥 ROUTES RECEIVED:", routes.length);

    if (!Array.isArray(routes) || routes.length === 0) {
      alert(translations[currentLanguage].noNearbyRoutes);
      return;
    }

window.currentRouteMarkers = [];
window.currentRouteLayers = [];

// Kreiraj pane samo ako ne postoji
if (!map.getPane('routesPane')) {
  map.createPane('routesPane');
  map.getPane('routesPane').style.zIndex = 400;
}

    

if (!map.getPane('markersPane')) {
  map.createPane('markersPane');
  map.getPane('markersPane').style.zIndex = 450;
}

routes.forEach(route => {

  const latlngs = JSON.parse(route.polyline).map(c =>
    L.latLng(c.lat, c.lng)
  );

  const poly = L.polyline(latlngs, {
    color: 'blue',
    weight: 4,
    opacity: 0.8,
    interactive: true
    // pane: 'routesPane'
  }).addTo(map);

  window.currentRouteLayers.push(poly);

  // Sačuvaj polyline uz rutu
  route._routePolyline = poly;

  // Klik na poliliniju → selektuj rutu
 poly.on('click', () => {

  // Vrati prethodnu poliliniju na normalno stanje
  if (window.selectedPolyline) {
    window.selectedPolyline.setStyle({
      color: 'blue',
      weight: 4,
      opacity: 0.8
    });
  }

  // Selektuj trenutnu poliliniju
  poly.setStyle({
    color: '#00ff88',
    weight: 6,
    opacity: 1
  });

  window.selectedPolyline = poly;


  // Otvori detalje rute
  const coords =
    JSON.parse(route.polyline);

  if (coords.length) {

  L.popup({ className: 'routePopup' })
      .setLatLng([
        coords[0].lat,
        coords[0].lng
      ])
      .setContent(
        getRoutePopupContent(route)
      )
      .openOn(map);

  }

});

}); // <-- kraj routes.forEach

//   const marker = L.marker(latlngs[0], {
//     icon: runnerIcon,
//     interactive: true
//     // pane: 'markersPane'
//    // zIndexOffset: 1000  // Dodajemo zIndexOffset da marker bude iznad drugih slojeva
//   }).addTo(map);

//   marker.options.routeData = route;

//   marker.bindPopup(`
//     <b>${route.username || translations[currentLanguage].unknownUser}</b><br>
//     🧭 ${translations[currentLanguage].distance}: ${Number(route.distance).toFixed(2)} km<br>
//     ⏱ ${translations[currentLanguage].speed}: ${Number(route.speed).toFixed(2)} km/h<br>
//     🏃‍♂️ ${route.routeName || translations[currentLanguage].unnamedRoute}
//   `);

// const selectPolyline = () => {

//   if (window.selectedPolyline) {
//     window.selectedPolyline.setStyle({
//       color: 'blue',
//       weight: 4,
//       opacity: 0.8
//     });
//   }

//   poly.setStyle({
//     color: '#00ff88',
//     weight: 6,
//     opacity: 1
//   });

//   // 🔥 NAJBITNIJE — VRATI MARKER IZNAD
// marker.setZIndexOffset(1000);

//   window.selectedPolyline = poly;
// };

//   // Klik na liniju
//   poly.on('click', selectPolyline);

//   // Klik na marker → popup + zelena linija
//   marker.on('click', () => {
//     marker.openPopup();
//     selectPolyline();
//      L.DomEvent.stopPropagation(e); // sprečava konflikt sa mapom
//   });

//   window.currentRouteMarkers.push(marker);
    const routeGroups = groupRoutesByLocation(routes, 120);

routeGroups.forEach(group => {

  // =========================
  // 1–6 RUTA
  // =========================
  if (group.routes.length <= 6) {

    const marker = L.marker(
      [group.latitude, group.longitude],
      {
        icon: createRouteMarkerIcon(
          group.routes.length
        )
      }
    );

    marker.addTo(map);

    marker.options.routeGroup = group;

 marker.on('click', () => {

  // =========================
  // 1 RUTA → DIREKTNO POPUP
  // =========================

  if (group.routes.length === 1) {

    createRouteSpider(group);

    map.removeLayer(marker);

    window.currentRouteMarkers =
      window.currentRouteMarkers.filter(
        m => m !== marker
      );

    return;
  }


  // =========================
  // 2+ RUTA → SPIDER
  // =========================

  if (map.hasLayer(marker)) {
    map.removeLayer(marker);
  }

  window.currentRouteMarkers =
    window.currentRouteMarkers.filter(
      m => m !== marker
    );

  createRouteSpider(group);

});

    window.currentRouteMarkers.push(marker);

  }


// =========================
// 7+ RUTA
// =========================
else {

    const marker = L.marker(
        [group.latitude, group.longitude],
        {
            icon: createRouteMarkerIcon(group.routes.length)
        }
    );

    marker.options.routeGroup = group;

    marker.addTo(map);

    marker.on('click', () => {

        const lastSix = group.routes
            .slice()
            .sort((a, b) =>
                new Date(b.created_at) -
                new Date(a.created_at)
            )
            .slice(0, 6);

        let html = "";

        lastSix.forEach(route => {

            html += `
                <div
                    class="route-item"
                    data-id="${route.id}"
                    style="cursor:pointer;"
                >
                    <b>
                        ${route.routeName ||
                            translations[currentLanguage].unnamedRoute}
                    </b>
                    <br>
                    🧭 ${Number(route.distance).toFixed(2)} km
                </div>
                <hr>
            `;
        });

        html += `
            <div id="showAllRoutesContainer">
                <button class="buttonCenter">
                    Prikaži svih ${group.routes.length}
                </button>
            </div>
        `;

        // PRVI KV FIT POPUP - POSLEDNJIH 6 RUTA

        const itemsElement = openMapGroupListPopup(
            "🏃‍♂️ Poslednjih 6 ruta",
            html
        );

        if (!itemsElement) return;

        // KLIK NA RUTU

        itemsElement
            .querySelectorAll('.route-item')
            .forEach(item => {

                item.addEventListener('click', () => {

                    const route = group.routes.find(
                        r => r.id == item.dataset.id
                    );

                    if (!route) return;

                    if (route._routePolyline) {
                        selectRoutePolyline(route._routePolyline);
                    }

                    const coords = JSON.parse(route.polyline);

                    if (coords.length) {

                        closeMapGroupList();

                        L.popup({
                            className: 'routePopup'
                        })
                            .setLatLng([
                                coords[0].lat,
                                coords[0].lng
                            ])
                            .setContent(getRoutePopupContent(route))
                            .openOn(map);
                    }
                });
            });

        // DUGME - DRUGI KV FIT POPUP SA PAGINACIJOM

        const button = itemsElement.querySelector('.buttonCenter');

        if (button) {

            button.addEventListener('click', () => {

                routeCurrentPage = 1;

                showAllRoutes(group, marker);

            });
        }
    });

    window.currentRouteMarkers.push(marker);

}

});

console.log("✅ ROUTES FETCH → SW TTL ACTIVE");

    console.log("✅ ROUTES FETCH → SW TTL ACTIVE");

  } catch (err) {
    console.error("❌ FETCH FAILED:", err);
    alert("Network/API error");
  }
}

// =================== GROUP TRAININGS BY LOCATION ===================
function groupTrainingsByLocation(trainings, radiusMeters = 20) {

  const groups = [];

  trainings.forEach(training => {

    let foundGroup = null;

    for (const group of groups) {

      const distance = map.distance(
        [training.latitude, training.longitude],
        [group.latitude, group.longitude]
      );

      if (distance <= radiusMeters) {
        foundGroup = group;
        break;
      }
    }

    if (foundGroup) {

      foundGroup.trainings.push(training);

      // malo pomeranje centra grupe
      foundGroup.latitude =
        foundGroup.trainings.reduce((sum, t) => sum + t.latitude, 0) /
        foundGroup.trainings.length;

      foundGroup.longitude =
        foundGroup.trainings.reduce((sum, t) => sum + t.longitude, 0) /
        foundGroup.trainings.length;

    } else {

      groups.push({
        latitude: training.latitude,
        longitude: training.longitude,
        trainings: [training]
      });

    }

  });

  return groups;
}

// =================== SHOW ALL TRAININGS ===================

let trainingCurrentPage = 1;
const trainingPageSize = 8;
let trainingPopupMode = "add";



function showAllTrainings(group, marker) {

    let html = "";

    const sortedTrainings = group.trainings
        .slice()
        .sort(
            (a, b) =>
                new Date(b.created_at) -
                new Date(a.created_at)
        );

    const start =
        (trainingCurrentPage - 1) * trainingPageSize;

    const end = start + trainingPageSize;


    // =============================================
    // TRENING LISTA
    // =============================================

    sortedTrainings
        .slice(start, end)
        .forEach(t => {

            html += `

                <div
                    class="training-item"
                    data-id="${t.id}"
                    style="cursor:pointer;"
                >

                    <b>${t.trainingName || "Training"}</b><br>

                    ⏱ ${t.duration || 0} min

                </div>

                <hr>

            `;

        });


    // =============================================
    // PAGINACIJA
    // =============================================

    const totalPages = Math.ceil(
        group.trainings.length / trainingPageSize
    );


    if (totalPages > 1) {

        html += `<div class="pagination">`;

        for (let i = 1; i <= totalPages; i++) {

            html += `

                <button
                    class="pageButton"
                    data-page="${i}"
                >

                    ${i}

                </button>

            `;

        }

        html += `</div>`;

    }


    // =============================================
    // OTVORI REGULARNI KV FIT POPUP
    // =============================================

    const itemsElement = openMapGroupListPopup(
        `🏋️ Svi treninzi (${group.trainings.length})`,
        html
    );

    if (!itemsElement) return;


    // =============================================
    // PAGINATION BUTTONS
    // =============================================

    const buttons =
        itemsElement.querySelectorAll(".pageButton");

    buttons.forEach(button => {

        button.addEventListener("click", () => {

            trainingCurrentPage = Number(
                button.dataset.page
            );

            showAllTrainings(group, marker);

        });

    });


    // =============================================
    // KLIK NA TRENING
    // =============================================

    const trainingItems =
        itemsElement.querySelectorAll(".training-item");

    trainingItems.forEach(item => {

        item.addEventListener("click", () => {

            const trainingId = item.dataset.id;

            const training = group.trainings.find(
                t => t.id == trainingId
            );

            if (!training) return;

            closeMapGroupList();

            openTrainingPopup(training);

        });

    });

}

// =================== OPEN TRAINING POPUP =================== 
 
function openTrainingPopup(training) { 
    trainingPopupMode = "view"; 
 
    document.getElementById("trainingPopupTitle").textContent = 
        trainingTranslations[currentLanguage].trainingDetailsTitle; 
 
    console.log("Opening training popup:", training); 
             
    document.getElementById("addTrainingPopup").style.display = "block"; 
 
    document.getElementById("trainingName").value = 
        training.trainingName || ""; 
 
    // document.getElementById("userName").value = 
    //     training.userName || ""; 
 
    document.getElementById("pushUps").value = 
        training.pushUps || 0; 
 
    document.getElementById("pullUps").value = 
        training.pullUps || 0; 
 
    document.getElementById("sitUps").value = 
        training.sitUps || 0; 
 
    if(document.getElementById("absCount")) { 
        document.getElementById("absCount").value = 
            training.absCount || 0; 
    } 
 
    if(document.getElementById("otherExercise")) { 
        document.getElementById("otherExercise").value = 
            training.otherExercise || ""; 
    } 
 
    if(document.getElementById("duration")) { 
        document.getElementById("duration").value = 
            training.duration || 0; 
    } 

    // OVDE DODAJ POZIV
displayTrainingCalories(training);


    // =================== READ ONLY ===================

    document.getElementById("trainingName").readOnly = true;
    // document.getElementById("userName").readOnly = true;
    document.getElementById("pushUps").readOnly = true;
    document.getElementById("pullUps").readOnly = true;
    document.getElementById("sitUps").readOnly = true;

    if(document.getElementById("absCount")) {
        document.getElementById("absCount").readOnly = true;
    }

    if(document.getElementById("otherExercise")) {
        document.getElementById("otherExercise").readOnly = true;
    }

    if(document.getElementById("duration")) {
        document.getElementById("duration").readOnly = true;
    }

    // =================== OTHER EXERCISES VIEW MODE ===================

const otherExercisesContainer = document.getElementById("otherExercisesContainer");

if (otherExercisesContainer) {

    // Sakrij Add dugme
    const addButton = document.getElementById("addOtherExerciseBtn");

    if (addButton) {
        addButton.style.display = "none";
    }

    // Sva polja su read-only
    otherExercisesContainer.querySelectorAll("input").forEach(input => {
        input.readOnly = true;
    });
}

    // =================== HIDE SAVE ===================

    document.querySelector(".saveButtonTraining").style.display = "none"; 
 
} 



// =================== FETCH NEARBY TRAININGS ===================

async function retrieveNearbyTrainings() {

    if (retrievingTrainings) {
        console.log("Already retrieving trainings...");
        return;
    }

    retrievingTrainings = true;

  // Očisti sve prethodne training markere
if (window.currentTrainingMarkers?.length) {

    window.currentTrainingMarkers.forEach(marker => {
        if (map.hasLayer(marker)) {
            map.removeLayer(marker);
        }
    });

}

window.currentTrainingMarkers = [];

  
  try {
    // 1️⃣ Čekamo geolokaciju
  const position = await new Promise((resolve, reject) => {
  navigator.geolocation.getCurrentPosition(
    resolve,
    reject,
    {
      enableHighAccuracy: true,   // koristi GPS kad može
      timeout: 30000,             // 30s timeout (rešava TTL + geo timeout)
      maximumAge: 0               // ne koristi keširanu lokaciju
    }
  );
});

    const { latitude, longitude } = position.coords;
    const radius = 35000;

    // // 2️⃣ Uklanjamo stare markere
    // if (window.currentTrainingMarkers) {
    //   window.currentTrainingMarkers.forEach(marker => map.removeLayer(marker));
    //   window.currentTrainingMarkers = [];
    // }

   const url = `/api/nearby-trainings?lat=${latitude}&lng=${longitude}&radius=${radius}`;

// 🔔 TTL trigger sa čekanjem da SW bude ready
if (navigator.serviceWorker) {
  if (navigator.serviceWorker.controller) {
    // SW je aktivan, odmah šalji
    navigator.serviceWorker.controller.postMessage({
      type: "CHECK_TTL",
      url
    });
  } else {
    // SW nije controller još, čekamo ready
    navigator.serviceWorker.ready.then(() => {
      navigator.serviceWorker.controller?.postMessage({
        type: "CHECK_TTL",
        url
      });
      console.log("🟢 TTL message sent after SW ready:", url);
    });
  }
}

    // 3️⃣ Fetch sa relativnim path-om (TTL radi automatski)
   const res = await fetch(url);

if (!res.ok) {
    throw new Error(`Nearby trainings HTTP error: ${res.status} ${res.statusText}`);
}

const contentType = res.headers.get("content-type");

if (!contentType || !contentType.includes("application/json")) {
    const responseText = await res.text();
    console.error("Expected JSON, received:", responseText.substring(0, 500));
    throw new Error("Nearby trainings returned HTML instead of JSON.");
}

const trainings = await res.json();

    if (!Array.isArray(trainings) || trainings.length === 0) {
      alert(translations[currentLanguage].noNearbyTrainings);
      return;
    }

// 4️⃣ Grupisanje treninga
// window.currentTrainingMarkers = [];

const trainingGroups = groupTrainingsByLocation(trainings, 120);

    const zoom = map.getZoom();

    console.log("CURRENT ZOOM:", zoom);
    // console.log("TRAININGS:", group.trainings.length);


trainingGroups.forEach(group => {


 // ==========================
// DO 6 TRENINGA - GRUPNI TEG
// ==========================

if (group.trainings.length <= 6) {


    const marker = L.marker(
        [group.latitude, group.longitude],
        {
            icon: dumbbellIcon
        }
    );


    const countMarker = L.marker(
        [group.latitude, group.longitude],
        {
            icon: L.divIcon({
                className: "training-count",
                html: `
                    <div class="training-count-number">
                        ${group.trainings.length}
                    </div>
                `,
                iconSize: [30,20],
                iconAnchor: [15,-10]
            }),
            interactive:false
        }
    );


    marker.addTo(map);
    countMarker.addTo(map);


    // čuvamo grupu za klik
    marker.options.trainingGroup = group;


   marker.on("click", () => {


    map.removeLayer(marker);
    map.removeLayer(countMarker);


    window.currentTrainingMarkers =
        window.currentTrainingMarkers.filter(
            m => m !== marker && m !== countMarker
        );


    createTrainingSpider(group);


});


    window.currentTrainingMarkers.push(marker);
    window.currentTrainingMarkers.push(countMarker);


}

  // ==========================
  // VIŠE OD 6 TRENINGA
  // ==========================

else {

    const marker = L.marker(
        [group.latitude, group.longitude],
        {
            icon: dumbbellIcon
        }
    );

    marker.options.trainingGroup = group;

    marker.addTo(map);


    marker.on("click", () => {

        // =========================================
        // POSLEDNJIH 6 TRENINGA
        // =========================================

        const lastSix = group.trainings
            .slice()
            .sort(
                (a, b) =>
                    new Date(b.created_at) -
                    new Date(a.created_at)
            )
            .slice(0, 6);


        let html = "";


        lastSix.forEach(t => {

            html += `

                <div
                    class="training-item"
                    data-id="${t.id}"
                    style="cursor:pointer;"
                >

                    <b>${t.trainingName || "Training"}</b><br>

                    ⏱ ${t.duration || 0} min

                </div>

                <hr>

            `;

        });


        // =========================================
        // PRIKAŽI SVE
        // =========================================

        html += `

            <div id="showAllContainer">

                <button class="buttonCenter">

                    Prikaži svih ${group.trainings.length}

                </button>

            </div>

        `;


        // =========================================
        // OTVORI REGULARNI KV FIT POPUP
        // =========================================

        const itemsElement = openMapGroupListPopup(
            "🏋️ Poslednjih 6 treninga",
            html
        );

        if (!itemsElement) return;


        // =========================================
        // KLIK NA TRENING
        // =========================================

        itemsElement
            .querySelectorAll(".training-item")
            .forEach(item => {

                item.addEventListener("click", () => {

                    const trainingId = item.dataset.id;

                    const training = group.trainings.find(
                        t => t.id == trainingId
                    );

                    if (!training) return;

                    closeMapGroupList();

                    openTrainingPopup(training);

                });

            });


        // =========================================
        // PRIKAŽI SVE TRENINGE
        // =========================================

        const button =
            itemsElement.querySelector(".buttonCenter");

        if (button) {

            button.addEventListener("click", () => {

                trainingCurrentPage = 1;

                showAllTrainings(group, marker);

            });

        }

    });


    window.currentTrainingMarkers.push(marker);

}

});

  } catch (err) {
    console.error("Could not retrieve nearby trainings:", err);
    alert(translations[currentLanguage].couldNotGetLocation + (err.message || ""));
  }
  finally {

    retrievingTrainings = false;

}
}

function createTrainingSpider(group) {

    const zoom = map.getZoom();


    // =================== MULTIPLE TRAININGS / SPIDER ===================

    group.trainings.forEach((t,index)=>{


        const angle =
            (2 * Math.PI * index) / group.trainings.length;


        let radius = 0.00010 * Math.pow(2, 15 - zoom);

        radius = Math.max(0.000025, Math.min(radius, 0.00055));


        if (zoom >= 15) {
            radius *= 1.50;
        }


        const lat =
            group.latitude +
            Math.cos(angle) * radius;


        const lng =
            group.longitude +
            Math.sin(angle) * radius;



        const marker = L.marker(
            [lat,lng],
            {
                icon:dumbbellIcon
            }
        );


        marker.options.trainingData = t;


        marker.addTo(map).bindPopup(`

            <div class="training-item" data-id="${t.id}">

                <b>${t.trainingName || translations[currentLanguage].unnamedTraining}</b><br>

                🏋️‍♂️ ${translations[currentLanguage].addTrainingPopupLabels.pushUps}: ${t.pushUps || 0}<br>
                💪 ${translations[currentLanguage].addTrainingPopupLabels.pullUps}: ${t.pullUps || 0}<br>
                🧍 ${translations[currentLanguage].addTrainingPopupLabels.sitUps}: ${t.sitUps || 0}<br>
                ⏱ ${translations[currentLanguage].addTrainingPopupLabels.duration}: ${t.duration || 0} min

            </div>

        `);


        marker.on("popupopen",()=>{

            const item =
            marker.getPopup()
            .getElement()
            ?.querySelector(".training-item");


            if(item){

                item.onclick=()=>{
                    openTrainingPopup(t);
                };

            }

        });


        window.currentTrainingMarkers.push(marker);


    });

}
// =================== BUTTON LISTENERS ===================
fetchNearbyRoutesButton.addEventListener("click", () => {
    mapContent.style.display = "none";
    retrieveRoutesPopup.style.display = "flex";
    hideMainButtons();
});

fetchNearbyTrainingsButton.addEventListener("click", () => {
    mapContent.style.display = "none";
    retrieveTrainingsPopup.style.display = "flex";
    hideMainButtons();
});


addTrainingButton.addEventListener('click', () => {

    trainingPopupMode = "add";

    // ENABLE CALCULATE CALORIES
    const calculateBtn = document.getElementById("calculateTrainingCaloriesBtn");

    if (calculateBtn) {
        calculateBtn.disabled = false;
    }

    // Omogući unos
    document.getElementById("trainingName").readOnly = false;
    // document.getElementById("userName").readOnly = false;
    document.getElementById("pushUps").readOnly = false;
    document.getElementById("pullUps").readOnly = false;
    document.getElementById("sitUps").readOnly = false;

    const absCount = document.getElementById("absCount");
    if (absCount) {
        absCount.readOnly = false;
        absCount.value = 0;
    }

    const duration = document.getElementById("duration");
    if (duration) {
        duration.readOnly = false;
        duration.value = 0;
    }

    // Očisti prethodne Other Exercises vrednosti
    const otherExercisesList =
        document.getElementById("otherExercisesList");

    if (otherExercisesList) {
        otherExercisesList.innerHTML = "";
    }

    // Očisti osnovna polja
    document.getElementById("trainingName").value = "";
    // document.getElementById("userName").value = "";
    document.getElementById("pushUps").value = 0;
    document.getElementById("pullUps").value = 0;
    document.getElementById("sitUps").value = 0;

    // Prikaži Save
    document.querySelector(".saveButtonTraining").style.display =
        "inline-block";

    document.getElementById("trainingPopupTitle").textContent =
        "Add Training";

    const addButton = document.getElementById("addOtherExerciseBtn");

if (addButton) {
    addButton.style.display = "block";
}

    addTrainingPopup.style.display = "block";

});

retrieveAllRoutesButton.addEventListener("click", () => {
    retrieveRoutesPopup.style.display = "none";
    mapContent.style.display = "block";
    showMainButtons();
    retrieveNearbyRoutes();
});

retrieveAllTrainingsButton.addEventListener("click", () => {
    retrieveTrainingsPopup.style.display = "none";
    mapContent.style.display = "block";
    showMainButtons();
    retrieveNearbyTrainings();
});

closeRetrieveRoutesPopup.addEventListener("click", () => {
    retrieveRoutesPopup.style.display = "none";
    mapContent.style.display = "block";
    showMainButtons();
});
closeRetrieveTrainingsPopup.addEventListener("click", () => {
    retrieveTrainingsPopup.style.display = "none";
    mapContent.style.display = "block";
    showMainButtons();
});


// =================== UPDATE MARKERS LANGUAGE ===================
function updateRouteMarkersLanguage(lang) {
  if (window.currentRouteMarkers) {
    window.currentRouteMarkers.forEach(marker => {
      const route = marker.options.routeData;
      if (!route) return;

      marker.setPopupContent(`
        <b>${route.username || translations[lang].unknownUser}</b><br>
        🛣 ${translations[lang].distance} ${route.distance.toFixed(2)} km<br>
        ⏱ ${translations[lang].speed} ${route.speed.toFixed(2)} km/h<br>
        ⏱ ${translations[lang].time} ${(Number(route.time_seconds) / 60).toFixed(2)} min<br>
        🏃‍♂️ ${translations[lang].routeName}: ${route.routeName || translations[lang].unnamedRoute}
      `);
    });
  }
}
function updateTrainingMarkersLanguage(lang) {
  if (window.currentTrainingMarkers) {
    window.currentTrainingMarkers.forEach(marker => {
      const t = marker.options.trainingData;
      if (!t) return;
      marker.setPopupContent(`
        <b>${t.trainingName || translations[lang].unnamedTraining}</b><br>
        🏋️‍♂️ ${translations[lang].addTrainingPopupLabels.pushUps}: ${t.pushUps || 0}<br>
        💪 ${translations[lang].addTrainingPopupLabels.pullUps}: ${t.pullUps || 0}<br>
        🧍 ${translations[lang].addTrainingPopupLabels.sitUps}: ${t.sitUps || 0}<br>
        ⏱ ${translations[lang].addTrainingPopupLabels.duration}: ${t.duration || 0} min
      `);
    });
  }
}

stopwatch.addEventListener('click', () => {
  stopwatchTriggered = true;
  timerTriggered = false;
  stopwatchDiv.style.display = "inline-flex";
  timerDiv.style.display = "none";
  
});

playListBtn.addEventListener('click', () => {
    Root.style.setProperty("z-index", "1000000", "important");
});

// =================== CLOSE POPUP ===================
window.closePage = function() {

  document.getElementById("addTrainingPopup")
  .style.display = "none";

};

// =================== INITIAL LANGUAGE SETUP ===================
updateInterfaceLanguage();
updateTrainingPopupLanguage(currentLanguage);
updateRouteMarkersLanguage(currentLanguage);
updateTrainingMarkersLanguage(currentLanguage);

// ================= DEVICE TRACKING =================

function generateDeviceId() {
  let id = localStorage.getItem("device_id");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("device_id", id);
  }
  return id;
}

async function getLocationName(lat, lng) {
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`);
        const data = await res.json();
        return data.display_name || "Unknown";
    } catch (err) {
        console.warn("Reverse geocoding failed:", err);
        return "Unknown";
    }
}

async function trackDevice() {
  try {
    let location = "Unknown";
    let locationName = "Unknown";
    let latitude, longitude;

    await new Promise((resolve) => {
      if (!navigator.geolocation) return resolve();
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          latitude = position.coords.latitude;
          longitude = position.coords.longitude;
          location = await getLocationName(latitude, longitude);

          // Dobijanje imena lokacije
          locationName = await getLocationName(latitude, longitude);

          resolve();
        },
        (err) => {
          console.warn("Geolocation failed:", err);
          resolve();
        },
        { timeout: 5000 }
      );
    });

    const payload = {
      device_id: generateDeviceId(),
      user_agent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      location: location,
      location_name: locationName // <--- ime lokacije
    };

    const res = await fetch("/api/device-track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    console.log("📱 Device tracked:", data);

  } catch (err) {
    console.error("Device tracking failed:", err);
  }
}

// POZIV SAMO JEDNOM
trackDevice();




document.addEventListener("DOMContentLoaded", () => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    console.log("Window width:", width);
    console.log("Window height:", height);

    // Ako želiš da automatski reaguješ na promenu veličine prozora
    window.addEventListener("resize", () => {
        console.log("Resized width:", window.innerWidth);
        console.log("Resized height:", window.innerHeight);
    });
});



// Formspree javascript for feedback button

const FORMSPREE_URL = "https://formspree.io/f/mpwvryrz";

const btnOpen = document.getElementById("openFeedbackBtn");
const btnClose = document.getElementById("closeFeedbackBtn");
const panel = document.getElementById("feedbackPopup");
const overlay = document.getElementById("feedbackOverlay");
const sendBtn = document.getElementById("sendFeedbackBtn");
const shareAppLinkBtn = document.getElementById("shareAppLinkBtn");
const textArea = document.getElementById("feedbackText");
const firstNameInput = document.getElementById("firstName");
const lastNameInput = document.getElementById("lastName");
const addPlaylistPopup1 = document.getElementById("addPlaylistPopup");

// Otvaranje popup-a
btnOpen.addEventListener("click", () => {
    panel.style.left = "7.5px";
    overlay.style.display = "block";
    Root.style.display = "none";
    distance.style.display = "none";
    speed.style.display = "none";
    startRouteButton.style.display = "none";
    stopRouteButton.style.display ="none";
    fetchNearbyRoutesButton.style.display = "none";
    fetchNearbyTrainingsButton.style.display = "none";
    addTrainingButton.style.display = "none";
    playListBtn.style.display = "none";
    addPlaylistPopup1.style.display = "none";
});

// ================= SHARE KV FIT LOGIN LINK =================

shareAppLinkBtn.addEventListener("click", async () => {

    const appUrl = "https://betaversionwebsite.onrender.com/login.html";

    const shareData = {
        title: "KV Workout",
        text: "Isprobaj KV Workout i počni da pratiš svoje treninge!",
        url: appUrl
    };

    try {
        if (navigator.share) {

            await navigator.share(shareData);

        } else if (navigator.clipboard && window.isSecureContext) {

            await navigator.clipboard.writeText(appUrl);

            alert(translations[currentLanguage].feedback.linkCopied);

        } else {

            window.prompt("Copy KV Fit link:", appUrl);

        }

    } catch (error) {

        if (error.name !== "AbortError") {
            console.error("Sharing failed:", error);
        }

    }
}); // ZATVARA shareAppLinkBtn.addEventListener

// Zatvaranje popup-a
function closeFeedbackPanel() {
    panel.style.left = "-450px";
    overlay.style.display = "none";
    Root.style.display = "block";
    distance.style.display = "block";
    speed.style.display = "block";
    startRouteButton.style.display = "block";
    stopRouteButton.style.display ="block";
    fetchNearbyRoutesButton.style.display = "block";
    fetchNearbyTrainingsButton.style.display = "block";
    addTrainingButton.style.display = "block";
    playListBtn.style.display = "block";
}
btnClose.addEventListener("click", closeFeedbackPanel);
overlay.addEventListener("click", closeFeedbackPanel);

// Send feedback
sendBtn.addEventListener("click", async () => {
    // Browser native validation
    if (!firstNameInput.checkValidity()) {
        firstNameInput.reportValidity();
        return;
    }
    if (!lastNameInput.checkValidity()) {
        lastNameInput.reportValidity();
        return;
    }
    if (!textArea.checkValidity()) {
        textArea.reportValidity();
        return;
    }

    const formData = new FormData();
  formData.append("First name", firstNameInput.value.trim());
  formData.append("Last name", lastNameInput.value.trim());
  formData.append("Message", textArea.value.trim());

    try {
        const res = await fetch(FORMSPREE_URL, {
            method: "POST",
            body: formData
        });

        if (res.ok) {
            alert("Your feedback was sent. Thank you!");
            firstNameInput.value = "";
            lastNameInput.value = "";
            textArea.value = "";
            closeFeedbackPanel();
        } else {
            alert("Failed to send feedback.");
        }
    } catch (err) {
        alert("Sent.");
    console.log("Error sending email:", err);
    }
});

/* ================= CUSTOM PLAYLIST + YOUTUBE PLAYER ================= */



document.addEventListener("DOMContentLoaded", () => {

const MAX_CUSTOM_SONGS = 28;

window.customPlaylist = window.customPlaylist || [];
let currentSongIndex = 0;
window.activePlayer = "static"; // po default-u statički player

// DOM elementi
const ytInput = document.getElementById("youtubeInput");
const suggestionsBox = document.getElementById("youtubeSuggestions");
const saveYoutubeBtn = document.getElementById("saveYoutubeBtn");
const cancelYoutubeBtn = document.getElementById("cancelYoutubeBtn");
const addPlaylistPopup = document.getElementById("addPlaylistPopup");
const customPlaylistElement = document.getElementById("kindOfMusic7"); 
const songCover = document.querySelector(".disk img");
const songNameElem = document.querySelector(".songName");
const artistNameElem = document.querySelector(".artistName");
const nextBtnPlayList = document.querySelector('.next-btnPlayList');
const previousBtnPlayList = document.querySelector('.previous-btnPlayList');

let selectedSongForAdd = null;
let ytInitialized = false;
let ytPlayer = null;
let youtubeScriptLoaded = false;

// --- Helper za extract video ID ---
function extractVideoId(url) {
    if (!url) return null;
    const patterns = [
        /(?:youtu\.be\/)([^?&\n]+)/,
        /[?&]v=([^?&\n]+)/,
        /youtube\.com\/embed\/([^?&\n]+)/,
        /youtube\.com\/shorts\/([^?&\n]+)/,
    ];
    for (const p of patterns) {
        const m = url.match(p);
        if (m && m[1]) return m[1];
    }
    if (/^[\w-]{10,}$/.test(url)) return url;
    return null;
}

// --- Osiguraj YT Player ---
function ensureYTPlayer() {
    return new Promise((resolve) => {
        if (ytInitialized && ytPlayer && ytPlayer.loadVideoById) return resolve(ytPlayer);
        if (!youtubeScriptLoaded) {
            const tag = document.createElement('script');
            tag.src = "https://www.youtube.com/iframe_api";
            document.body.appendChild(tag);
            youtubeScriptLoaded = true;
        }
        const checkYT = () => {
            if (window.YT && window.YT.Player && !ytInitialized) {
                ytInitialized = true;
                ytPlayer = new YT.Player('audioContainer', {
                    height: '0',
                    width: '0',
                    videoId: '',
                    events: { onReady: () => resolve(ytPlayer) },
                    playerVars: { autoplay: 1, controls: 0 }
                });
              window.ytPlayer = ytPlayer; // ⬅ OVO DODATI
            } else {
                setTimeout(checkYT, 100);
            }
        };
        checkYT();
    });
  
}

window.ensureYTPlayer = ensureYTPlayer;

// --- Play song ---
function playYouTube(songObj) {
    if (!songObj) return;
    ensureYTPlayer().then(() => {
        const vid = extractVideoId(songObj.path);
        if (!vid) return;
        ytPlayer.loadVideoById(vid);
        if (songCover) songCover.src = songObj.cover;
        if (songNameElem) songNameElem.textContent = songObj.name;
        if (artistNameElem) artistNameElem.textContent = songObj.artist;
    });
}

// --- Update Next/Prev buttons ---
function updateNextPrevVisibility() {
    const nextBtn = document.querySelector(".next-btn");
    const prevBtn = document.querySelector(".pervious-btn");



    if (!nextBtn || !prevBtn) {
        setTimeout(updateNextPrevVisibility, 100);
        return;
    }

    // Statički player → dugmad uvek vidljiva
    if (window.activePlayer === "static") {
        nextBtn.style.display = "inline-block";
        prevBtn.style.display = "inline-block";
    } 
    // Custom playlist → vidljivo samo ako ima pesama
    else if (window.activePlayer === "custom" && window.customPlaylist.length > 0) {
        nextBtn.style.display = "inline-block";
        prevBtn.style.display = "inline-block";
    } 
    else {
        nextBtn.style.display = "none";
        prevBtn.style.display = "none";
    }
}
    window.updateNextPrevVisibility = updateNextPrevVisibility;

// --- Save song to playlist ---
saveYoutubeBtn && saveYoutubeBtn.addEventListener("click", async () => {
    if (!selectedSongForAdd) return alert("Select a song first.");
    if (window.customPlaylist.length >= MAX_CUSTOM_SONGS) return alert("Limit reached.");

    await ensureYTPlayer();
    window.customPlaylist.push(selectedSongForAdd);
    currentSongIndex = window.customPlaylist.length - 1;

    if (customPlaylistElement) customPlaylistElement.style.display = "block";
    localStorage.setItem("customPlaylist_v1", JSON.stringify(window.customPlaylist));
    window.activePlayer = "custom"; // tek sada aktivira Custom playlist
    enableCustomPlayerUI();
    playYouTube(window.customPlaylist[currentSongIndex]);

    selectedSongForAdd = null;
    ytInput.value = "";
    suggestionsBox.innerHTML = "";
    if (addPlaylistPopup) addPlaylistPopup.style.display = "none";
    setPlaylistToCustomUI();

    /* ================= STYLING ZA CUSTOM PLAYLIST ================= */
  // const currentText = List[0]?.textContent.trim();
  const currentText = kindOfMusic?.textContent.trim();
    if (currentText === "Custom Playlist") {
        nextBtnPlayList.style.marginTop = "-20%";
        nextBtnPlayList.style.marginLeft = "80%";

        previousBtnPlayList.style.marginTop = "-26%";
        previousBtnPlayList.style.marginLeft = "-25%";

        const customPlaylistLabel = document.getElementById("kindOfMusic7");

        if (customPlaylistLabel && kindOfMusic) {
            kindOfMusic.textContent = customPlaylistLabel.textContent;
            customPlaylistLabel.style.display = "none";
            kindOfMusic.style.setProperty("margin-top", "-24%", "important");
            kindOfMusic.style.setProperty("margin-left", "1%", "important");
            kindOfMusic.style.setProperty("min-width", "159px", "important");
        }
    }
  else {

      kindOfMusic.style.removeProperty("min-width");
    
    if (currentText === "Narodna") {
        nextBtnPlayList.style.marginTop = "-37%";
        previousBtnPlayList.style.marginTop = "-37%";
        nextBtnPlayList.style.marginLeft = "10%";
        previousBtnPlayList.style.marginLeft = "-25%";
        kindOfMusic.style.setProperty("margin-top", "-34%", "important");
        kindOfMusic.style.setProperty("margin-left", "0%", "important");
    }
    else if (currentText === "Promo" || currentText === "Balkan") {
        nextBtnPlayList.style.marginTop = "-44%";
        previousBtnPlayList.style.marginTop = "-43.5%";
        nextBtnPlayList.style.marginLeft = "10%";
        previousBtnPlayList.style.marginLeft = "-25%";
        kindOfMusic.style.setProperty("margin-top", "-40%", "important");
        kindOfMusic.style.setProperty("margin-left", "0%", "important");
    }
    else if (currentText === "Classics") {
        nextBtnPlayList.style.marginTop = "-40%";
        previousBtnPlayList.style.marginTop = "-40%";
        nextBtnPlayList.style.marginLeft = "10%";
        previousBtnPlayList.style.marginLeft = "-25%";
        kindOfMusic.style.setProperty("margin-top", "-36%", "important");
        kindOfMusic.style.setProperty("margin-left", "0%", "important");
    }
    else {
        nextBtnPlayList.style.marginTop = "-45%";
        previousBtnPlayList.style.marginTop = "-46%";
        nextBtnPlayList.style.marginLeft = "10%";
        previousBtnPlayList.style.marginLeft = "-25%";
        kindOfMusic.style.setProperty("margin-top", "-43%", "important");
        kindOfMusic.style.setProperty("margin-left", "0%", "important");
    }
}
    updateNextPrevVisibility();
});

  
// --- Add playlist dugme ---
// document.getElementById("fetchCustomPlaylistButton")?.addEventListener("click", () => {
 
//     updateNextPrevVisibility();
//     if (addPlaylistPopup) {
//         addPlaylistPopup.style.display = "block";
//         ytInput.value = "";
//         selectedSongForAdd = null;
//         suggestionsBox.innerHTML = "";
//         ytInput.focus();
//     }
// });

  
// --- Add Music popup ---
document.getElementById("fetchCustomPlaylistButton")?.addEventListener("click", () => {
    const popup = document.getElementById("addMusicPopup");
    const mapContent = document.getElementById("mapContent");

    if (!popup) return;

    // Sakrij mapu
    if (mapContent) {
        mapContent.style.display = "none";
    }

    // Sakrij glavne dugmiće
    [
        "startRouteButton",
        "stopRouteButton",
        "fetchNearbyRoutesButton",
        "fetchNearbyTrainingsButton",
        "fetchCustomPlaylistButton",
        "fetchAddTrainingButton"
    ].forEach(id => {
        const button = document.getElementById(id);
        if (button) button.style.setProperty("display", "none", "important");
    });

    popup.style.display = "flex";
});

function closeAddMusicPopup() {
    const popup = document.getElementById("addMusicPopup");
    const mapContent = document.getElementById("mapContent");

    if (popup) popup.style.display = "none";

    // Vrati mapu
    if (mapContent) {
        mapContent.style.display = "block";
    }

    // Vrati glavne dugmiće
    [
        "startRouteButton",
        "stopRouteButton",
        "fetchNearbyRoutesButton",
        "fetchNearbyTrainingsButton",
        "fetchCustomPlaylistButton",
        "fetchAddTrainingButton"
    ].forEach(id => {
        const button = document.getElementById(id);
        if (button) button.style.removeProperty("display");
    });
}

document.getElementById("closeAddMusicPopup")?.addEventListener(
    "click",
    closeAddMusicPopup
);

document.getElementById("closeAddMusicPopupLink")?.addEventListener("click", event => {
    event.preventDefault();
    closeAddMusicPopup();
});
  // =================== RADIO POPUP ===================

document.getElementById("addRadioChoice")?.addEventListener("click", () => {

    const radioPopup = document.getElementById("radioPopup");
    const addMusicPopup = document.getElementById("addMusicPopup");

    if (radioPopup) {
        radioPopup.style.display = "flex";
    }

    if (addMusicPopup) {
        addMusicPopup.style.setProperty("border", "none", "important");
    }

});


document.getElementById("closeRadioPopup")?.addEventListener("click", () => {

    const radioPopup = document.getElementById("radioPopup");
    const addMusicPopup = document.getElementById("addMusicPopup");

    if (radioPopup) {
        radioPopup.style.display = "none";
    }

    if (addMusicPopup) {
        addMusicPopup.style.removeProperty("border");
    }

});


document.getElementById("closeRadioPopupBottom")?.addEventListener("click", (event) => {

    event.preventDefault();

    const radioPopup = document.getElementById("radioPopup");
    const addMusicPopup = document.getElementById("addMusicPopup");

    if (radioPopup) {
        radioPopup.style.display = "none";
    }

    if (addMusicPopup) {
        addMusicPopup.style.removeProperty("border");
    }

});

  // =================== RADIO STATIONS LIST ===================

function renderRadioStations() {

    const list = document.getElementById("radioStationsList");

    if (!list) return;

    list.innerHTML = "";

    radioStations.forEach((station) => {

        const stationElement = document.createElement("div");

        stationElement.className = "radioStation";

        stationElement.innerHTML = `
            <img src="${station.logo}" alt="${station.name}">

            <div class="radioStationInfo">

                <div class="radioStationName">
                    ${station.name}
                </div>

                <div class="radioStationGenre">
                    ${station.genre}
                </div>

            </div>

            <div class="radioSelect"></div>
        `;

      stationElement.addEventListener("click", () => {

          closeAllPopupsAndMap();

    document.querySelectorAll("#radioPopup .radioStation")
        .forEach(item => item.classList.remove("selected"));

    stationElement.classList.add("selected");

    const radioAudio = document.getElementById("radioAudio");

    if (!radioAudio) return;

    radioAudio.src = station.stream;
          if (window.showRadioOnDisk) {
    window.showRadioOnDisk(station.logo);
}

    radioAudio.play()
        .then(() => {
            console.log("Radio playing:", station.name);
        })
        .catch(error => {
            console.error("Radio playback error:", error);
        });

});

        list.appendChild(stationElement);
    });
}

renderRadioStations();

// --- Add Playlist Choice ---
document.getElementById("addPlaylistChoice")?.addEventListener("click", () => { 
  
    updateNextPrevVisibility(); 

    if (addPlaylistPopup) { 
        addPlaylistPopup.style.display = "block"; 
        ytInput.value = ""; 
        selectedSongForAdd = null; 
        suggestionsBox.innerHTML = ""; 
        ytInput.focus(); 
    } 
});

// --- Cancel dugme ---
cancelYoutubeBtn?.addEventListener("click", () => {
    selectedSongForAdd = null;
    ytInput.value = "";
    suggestionsBox.innerHTML = "";
    if (addPlaylistPopup) addPlaylistPopup.style.display = "none";
});

// --- Search input ---
// ytInput?.addEventListener("input", async () => {
//     const v = ytInput.value.trim();
//     selectedSongForAdd = null;
//     suggestionsBox.innerHTML = "";

//     if (!v) { suggestionsBox.style.display = "none"; return; }

//     if (v.includes("youtube.com") || v.includes("youtu.be") || /^[a-zA-Z0-9_-]{10,}$/.test(v)) {
//         suggestionsBox.style.display = "none";
//         const vid = extractVideoId(v);
//         if (vid) {
//           const info = await fetch(`/api/youtube/video?id=${vid}`)
//     .then(r => r.json())
//     .then(d => d.items?.[0]?.snippet)
//     .catch(() => null);
//             if (info) {
//                 selectedSongForAdd = {
//                     name: info.title,
//                     artist: info.channelTitle,
//                     cover: `https://img.youtube.com/vi/${vid}/maxresdefault.jpg`,
//                     path: `https://www.youtube.com/watch?v=${vid}`
//                 };
//                 ytInput.value = selectedSongForAdd.name;
//             }
//         }
//         return;
//     }

// --- Search input sa debounce ---
function debounce(fn, delay) {
    let timeoutId;
    return function (...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => fn.apply(this, args), delay);
    };
}

ytInput?.addEventListener("input", debounce(async () => {
    const v = ytInput.value.trim();
    selectedSongForAdd = null;
    suggestionsBox.innerHTML = "";

    if (!v) {
        suggestionsBox.style.display = "none";
        return;
    }

    // LINK / VIDEO ID
    if (
        v.includes("youtube.com") ||
        v.includes("youtu.be") ||
        /^[a-zA-Z0-9_-]{10,}$/.test(v)
    ) {
        suggestionsBox.style.display = "none";
        const vid = extractVideoId(v);
        if (!vid) return;

        const info = await fetch(`/api/youtube/video?id=${vid}`)
            .then(r => r.json())
            .then(d => d.items?.[0]?.snippet)
            .catch(() => null);

        if (info) {
            selectedSongForAdd = {
                name: info.title,
                artist: info.channelTitle,
                cover: `https://img.youtube.com/vi/${vid}/maxresdefault.jpg`,
                path: `https://www.youtube.com/watch?v=${vid}`
            };
            ytInput.value = selectedSongForAdd.name;
        }
        return;
    }

    // SEARCH
    const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(v)}`);
    const data = await res.json();
    const items = data.items || [];

    if (!items.length) {
        suggestionsBox.style.display = "none";
        return;
    }

    suggestionsBox.style.display = "block";
    suggestionsBox.innerHTML = "";

    items.forEach(it => {
        const div = document.createElement("div");
        div.className = "suggestion-item";
        div.innerHTML = `${it.snippet.title} - ${it.snippet.channelTitle}`;
        div.addEventListener("click", () => {
            selectedSongForAdd = {
                name: it.snippet.title,
                artist: it.snippet.channelTitle,
                cover: `https://img.youtube.com/vi/${it.id.videoId}/maxresdefault.jpg`,
                path: `https://www.youtube.com/watch?v=${it.id.videoId}`
            };
            ytInput.value = selectedSongForAdd.name;
            suggestionsBox.style.display = "none";
        });
        suggestionsBox.appendChild(div);
    });
}, 300));

 
// --- Load from localStorage ---
(function loadCustomFromLocal() {
    try {
        const raw = localStorage.getItem("customPlaylist_v1");
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return;
        window.customPlaylist.length = 0;
        arr.slice(0, MAX_CUSTOM_SONGS).forEach(song => window.customPlaylist.push(song));
        if (window.customPlaylist.length && customPlaylistElement) customPlaylistElement.style.display = "block";
    } catch { window.customPlaylist.length = 0; }
})();
  
function setPlaylistToCustomUI() {
    currentPlayList = 6; // indeks za Custom Playlist
    window.activePlayer = "custom";
    
    if (customPlaylistElement) {
        customPlaylistElement.style.display = "block";
        customPlaylistElement.innerText = "Custom Playlist"; // labela na vrhu
    }

    updateNextPrevVisibility();
}

// --- Dev test songs ---
// window.customPlaylist = [
//     { name: "TEST SONG 1", artist: "Test Artist", cover: "https://img.youtube.com/vi/dQw4w9WgXcQ/mqdefault.jpg", path: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
//     { name: "TEST SONG 2", artist: "Test Artist", cover: "https://img.youtube.com/vi/9bZkp7q19f0/mqdefault.jpg", path: "https://www.youtube.com/watch?v=9bZkp7q19f0" }
// ];
currentSongIndex = 0;

// ensureYTPlayer().then(() => { playYouTube(window.customPlaylist[0]); });

// --- Next/Prev buttons ---
const nextBtn = document.querySelector(".next-btn");
const prevBtn = document.querySelector(".pervious-btn");

function safeNext() {
    if (window.activePlayer === "custom" && window.customPlaylist.length > 0) {
        currentSongIndex = (currentSongIndex + 1) % window.customPlaylist.length;
        playYouTube(window.customPlaylist[currentSongIndex]);
    } else {
        // statički player koristi svoje dugme i audio element (kao pre)
  
    }
}

function safePrev() {
    if (window.activePlayer === "custom" && window.customPlaylist.length > 0) {
        currentSongIndex = (currentSongIndex - 1 + window.customPlaylist.length) % window.customPlaylist.length;
        playYouTube(window.customPlaylist[currentSongIndex]);
    } else {

    }
}

  // --- Switch između tabova (Custom vs Static player) ---
const tabElements = [
    document.getElementById("kindOfMusic1"),
    document.getElementById("kindOfMusic2"),
    document.getElementById("kindOfMusic3"),
    document.getElementById("kindOfMusic4"),
    document.getElementById("kindOfMusic5"),
    document.getElementById("kindOfMusic6"),
    document.getElementById("kindOfMusic7"), // Custom Playlist
    document.getElementById("kindOfMusic8")
];

// --- Kada se klikne na Custom Playlist tab ---
tabElements[6].addEventListener("click", () => {

    if (window.clearRadioDisk) {
        window.clearRadioDisk();
    }


    window.activePlayer = "custom";
    
    if (customPlaylistElement) {
        customPlaylistElement.style.display = "block";
        customPlaylistElement.innerText = "Custom Playlist";
    }

    // --- ⬅ OVDE DODAJEMO ---
    if (window.customPlaylist.length > 0) {
        window.ensureYTPlayer().then(() => {
            playYouTube(window.customPlaylist[currentSongIndex]);
        });
    }

    updateNextPrevVisibility();
});

// if (nextBtn) { nextBtn.replaceWith(nextBtn.cloneNode(true)); }
// if (prevBtn) { prevBtn.replaceWith(prevBtn.cloneNode(true)); }

// const newNext = document.querySelector(".next-btn");
// const newPrev = document.querySelector(".pervious-btn");

// if (newNext) newNext.addEventListener("click", safeNext);
// if (newPrev) newPrev.addEventListener("click", safePrev);

  nextBtn?.addEventListener("click", () => {
    if (window.activePlayer === "custom") safeNext();
});

prevBtn?.addEventListener("click", () => {
    if (window.activePlayer === "custom") safePrev();
});

  

updateNextPrevVisibility();
});

window.disableCustomPlayer = function () {
    if (window.ytPlayer && window.ytPlayer.pauseVideo) {
        window.ytPlayer.pauseVideo();
    }

    const ytContainer = document.getElementById("audioContainer");
    if (ytContainer) ytContainer.style.display = "none";

    // ⬅ LOKALNI QUERY (scope-safe)
    const customPlaylistElement = document.getElementById("kindOfMusic7");
    if (customPlaylistElement) {
        customPlaylistElement.style.display = "none";
    }

    window.activePlayer = "static";
};

function enableCustomPlayerUI() {
    const ytContainer = document.getElementById("audioContainer");
    if (ytContainer) {
        ytContainer.style.display = "block";
    }
}

// --- Ovo je developer verzija za ubrizgagvanje test pesama kada search istekne. 
function playTestCustomPlaylist() {
    // Test pesme
   // --- Test / Custom pesme sa poznatim izvođačima
window.customPlaylist = [
    { 
        name: "Rockin’ Around the Christmas Tree", 
        artist: "Brenda Lee", 
        cover: "https://upload.wikimedia.org/wikipedia/en/0/0a/Brenda_Lee_-_Rockin%27_Around_the_Christmas_Tree.jpg", 
        path: "https://www.youtube.com/watch?v=_6xNuUEnh2g" 
    },
    { 
        name: "Last Christmas", 
        artist: "Wham!", 
        cover: "https://upload.wikimedia.org/wikipedia/en/3/3b/Wham!_-_Last_Christmas.png", 
        path: "https://www.youtube.com/watch?v=E8gmARGvPlI" 
    },
    { 
        name: "All I Want for Christmas Is You", 
        artist: "Mariah Carey", 
        cover: "https://upload.wikimedia.org/wikipedia/en/6/6e/All_I_Want_for_Christmas_Is_You.png", 
        path: "https://www.youtube.com/watch?v=yXQViqx6GMY" 
    },
    { 
        name: "Counting Stars", 
        artist: "OneRepublic", 
        cover: "https://upload.wikimedia.org/wikipedia/en/6/65/Counting_Stars_-_OneRepublic.jpg", 
        path: "https://www.youtube.com/watch?v=hT_nvWreIhg" 
    },
    { 
        name: "Shape of You", 
        artist: "Ed Sheeran", 
        cover: "https://upload.wikimedia.org/wikipedia/en/4/45/Shape_Of_You_%28Official_Single_Cover%29_by_Ed_Sheeran.png", 
        path: "https://www.youtube.com/watch?v=JGwWNGJdvx8" 
    },
    { 
        name: "Unstoppable", 
        artist: "Sia", 
        cover: "https://upload.wikimedia.org/wikipedia/en/1/12/Sia_-_Unstoppable.png", 
        path: "https://www.youtube.com/watch?v=c5M5c9D9C2k" 
    },
    { 
        name: "Rolling in the Deep", 
        artist: "Adele", 
        cover: "https://upload.wikimedia.org/wikipedia/en/1/11/Adele_-_Rolling_in_the_Deep.png", 
        path: "https://www.youtube.com/watch?v=rYEDA3JcQqw" 
    },
    { 
        name: "Ocean Eyes", 
        artist: "Billie Eilish", 
        cover: "https://upload.wikimedia.org/wikipedia/en/3/3e/Billie_Eilish_-_Ocean_Eyes.png", 
        path: "https://www.youtube.com/watch?v=viimfQi_pUw" 
    },
    { 
        name: "Bad Guy", 
        artist: "Billie Eilish", 
        cover: "https://upload.wikimedia.org/wikipedia/en/7/7c/Bad_Guy_by_Billie_Eilish.png", 
        path: "https://www.youtube.com/watch?v=DyDfgMOUjCI" 
    },
    { 
        name: "7 Rings", 
        artist: "Ariana Grande", 
        cover: "https://upload.wikimedia.org/wikipedia/en/3/30/Ariana_Grande_-_7_rings.png", 
        path: "https://www.youtube.com/watch?v=QYh6mYIJG2Y" 
    },
    { 
        name: "The Fate of Ophelia", 
        artist: "Taylor Swift", 
        cover: "https://upload.wikimedia.org/wikipedia/en/9/9b/Taylor_Swift_-_The_Fate_of_Ophelia.png", 
        path: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" 
    },
    { 
        name: "Psycho", 
        artist: "BABYMONSTER", 
        cover: "https://upload.wikimedia.org/wikipedia/en/0/0e/BABYMONSTER_-_We_Go_Up_EP.png", 
        path: "https://www.youtube.com/watch?v=5Tn3yRoK6mA" 
    },
    { 
        name: "We Go Up", 
        artist: "BABYMONSTER", 
        cover: "https://upload.wikimedia.org/wikipedia/en/0/0e/BABYMONSTER_-_We_Go_Up_EP.png", 
        path: "https://www.youtube.com/watch?v=5Tn3yRoK6mA" 
          }
    // ,
    // { 
    //     name: "Čokolada", 
    //     artist: "AN NA", 
    //     cover: "https://is5-ssl.mzstatic.com/image/thumb/Music125/v4/5a/2d/42/5a2d4275-17c6-c5e4-3274-b06b00c58d85/source/600x600bb.jpg", 
    //     path: "https://www.youtube.com/watch?v=EXAMPLE_ANNA" 
    // }
];
 // --- Aktiviraj custom player ---
    window.activePlayer = "custom";
    currentSongIndex = 0;

    // Dve labele
    const customPlaylistElement = document.getElementById("kindOfMusic7"); // stara labela
    const mainLabelElement = document.getElementById("kindOfMusic1");       // nova glavna labela

    // --- Sakrij staru labelu i postavi naziv na glavnoj ---
    if (customPlaylistElement) {
        customPlaylistElement.style.display = "none";  // gasimo staru labelu
    }

    if (mainLabelElement) {
        mainLabelElement.style.display = "block";      // prikazujemo glavnu labelu
        mainLabelElement.innerText = "Custom Playlist"; // postavljamo naziv
    }

    // --- Resetuj prethodne stilove ---
    mainLabelElement.style.removeProperty("margin-top");
    mainLabelElement.style.removeProperty("margin-left");
    mainLabelElement.style.removeProperty("min-width");

    nextBtnPlayList.style.removeProperty("margin-top");
    nextBtnPlayList.style.removeProperty("margin-left");
    previousBtnPlayList.style.removeProperty("margin-top");
    previousBtnPlayList.style.removeProperty("margin-left");

    // --- Postavi inicijalne pozicije dugmadi i labele samo prvi put ---
    mainLabelElement.style.setProperty("margin-top", "-24%", "important");
    mainLabelElement.style.setProperty("margin-left", "-22%", "important");
    mainLabelElement.style.setProperty("min-width", "159px", "important");

    nextBtnPlayList.style.marginTop = "-26%";
    nextBtnPlayList.style.marginLeft = "1%";
    previousBtnPlayList.style.marginTop = "-26%";
    previousBtnPlayList.style.marginLeft = "-41%";

    // --- Prikaz Next/Prev dugmadi (dalja logika Next/Prev preuzima kontrolu) ---
    updateNextPrevVisibility();

    // --- Osiguraj YT Player i pokreni prvu pesmu ---
    window.ensureYTPlayer().then(() => {
        window.enableCustomPlayerUI();
        playYouTube(window.customPlaylist[currentSongIndex]);
    });
}

// Dodaj listener za test dugme
document.getElementById("testCustomBtn")?.addEventListener("click", playTestCustomPlaylist);

//Dodajemo TTL
const DATA_CACHE = "data-v1";
const TTL = 10 * 1000; // 10s test



self.addEventListener("fetch", event => {
  const req = event.request;
  const url = new URL(req.url);

console.log("🟣 SW RAW FETCH:", req.method, req.destination, url.pathname);
 
  // HARD GUARDS
  if (req.method !== "GET") return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  // if (url.origin !== self.location.origin) return;
  if (!url.pathname.startsWith("/api/")) return;
  if (req.destination === "audio" || req.destination === "video") return;
  if (req.headers.has("range")) return;

  event.respondWith(handleApiRequest(req));
});

async function handleApiRequest(req) {
  const cache = await caches.open(DATA_CACHE);

  // Pokušaj da uzmeš iz keša
  const cached = await cache.match(req);
  if (cached) {
    const fetchedAt = Number(cached.headers.get("sw-fetched-at"));
    if (fetchedAt && Date.now() - fetchedAt < TTL) {
      console.log("🟢 Cache hit:", req.url);
      return cached;
    }
  }

  try {
    const network = await fetch(req);

    // ⚠️ Sigurni filter
    if (network.type !== "basic" || network.status !== 200) {
      console.log("⚠️ Skipping cache (not 200/basic):", req.url, network.status, network.type);
      return network;
    }

    // Napravi response sa sw-fetched-at
    const headers = new Headers(network.headers);
    headers.set("sw-fetched-at", Date.now().toString());

    const blob = await network.clone().blob();
    const response = new Response(blob, {
      status: network.status,
      statusText: network.statusText,
      headers
    });

    await cache.put(req, response.clone());
    console.log("🔄 Cache refreshed:", req.url);
    return response;

  } catch (err) {
    console.log("❌ Network failed, using cache if available:", req.url);
    if (cached) return cached;

    return new Response(
      JSON.stringify({ error: "offline" }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    );
  }
}

window.fetchNearbyRoutes = retrieveNearbyRoutes;
window.fetchNearbyTrainings = retrieveNearbyTrainings;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(registrations => {
    registrations.forEach(registration => {
      console.log(`Unregistering service worker: ${registration}`);
      registration.unregister();  // Brisanje starih registracija
    });

    // Zatim registrovanje novog Service Worker-a
    navigator.serviceWorker.register('/sw.js').then(reg => {
      console.log('✅ Service Worker registered:', reg);
    }).catch(err => {
      console.error("❌ Service Worker registration failed:", err);
    });
  }).catch(err => {
    console.error("❌ Error while fetching service worker registrations:", err);
  });
}

// ===============================
// OFFLINE TRAINING STORAGE
// ===============================
function saveTrainingOffline(trainingData) {
    let queue = JSON.parse(localStorage.getItem("offline_trainings")) || [];
    queue.push({
        ...trainingData,
        _offlineId: crypto.randomUUID(),
        _timestamp: Date.now()
    });
    localStorage.setItem("offline_trainings", JSON.stringify(queue));
    console.log("📦 Training saved OFFLINE queue:", queue);

    if ("serviceWorker" in navigator && "SyncManager" in window) {
        navigator.serviceWorker.ready.then(reg => {
            return reg.sync.register("sync-trainings");
        }).then(() => {
            console.log("🔁 Sync registered");
        }).catch(err => {
            console.log("❌ Sync register failed:", err);
        });
    }
}

// ===============================
// ONLINE SAVE
// ===============================
async function saveTrainingOnline(trainingData) {

    const { data: { session: currentSession }, error } =
        await supabase.auth.getSession();

    if (error || !currentSession) {
        throw new Error("KV Fit: Authentication required.");
    }

    return fetch('https://betaversionwebsite.onrender.com/api/save-training', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${currentSession.access_token}`
        },
        body: JSON.stringify(trainingData)
    })
    .then(res => {
        if (!res.ok) throw new Error("Network error");
        return res.json();
    });
}

// ===============================
// MAIN FUNCTION (REPLACEMENT)
// ===============================
function saveTraining(trainingData) {



    if (navigator.onLine) {
        saveTrainingOnline(trainingData)
            .then(data => {
                console.log("✅ Training saved ONLINE:", data);
            })
            .catch(err => {
                console.log("⚠️ Online failed → saving offline", err);
                saveTrainingOffline(trainingData);
            });

    } else {
        console.log("📴 Offline mode → saving offline");
        saveTrainingOffline(trainingData);
    }
}

// ===============================
// OFFLINE TRAINING SYNC
// ===============================
async function syncOfflineTrainings() {

    const offlineTrainings = JSON.parse(
        localStorage.getItem("offline_trainings") || "[]"
    );

    if (offlineTrainings.length === 0) return;

    const { data: { session: currentSession }, error } =
        await supabase.auth.getSession();

    if (error || !currentSession) {
        console.error("❌ No active Supabase session.");
        return;
    }

    offlineTrainings.forEach(training => {

        const payload = {
            trainingName: String(training.trainingName || ""),
            userName: String(training.userName || ""),
            pushUps: Number(training.pushUps) || 0,
            pullUps: Number(training.pullUps) || 0,
            sitUps: Number(training.sitUps) || 0,
            absCount: Number(training.absCount) || 0,
            otherExercise: String(training.otherExercise || ""),
            duration: Number(training.duration) || 0,
            latitude: Number(training.latitude),
            longitude: Number(training.longitude)
        };

        console.log("📤 CLEAN TRAINING PAYLOAD:", payload);

        fetch("https://betaversionwebsite.onrender.com/api/save-training", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${currentSession.access_token}`
            },
            body: JSON.stringify(payload)
        })
        .then(res => {
            if (!res.ok) throw new Error("Server responded " + res.status);
            return res.json();
        })
        .then(() => {
            console.log("✅ Offline training synced:", payload.trainingName);
        })
        .catch(err => {
            console.error("❌ Sync failed:", err);
        });

    });

    localStorage.removeItem("offline_trainings");
}
// ===============================
// AUTOMATSKI EVENT KADA DOĐE ONLINE
// ===============================
window.addEventListener('online', () => {
    console.log("🌐 Back online! Syncing offline trainings...");
    syncOfflineTrainings();
});



// window.getUserUUID = function () {
//     let userUUID = localStorage.getItem("userUUID");

//     if (!userUUID) {
//         userUUID = crypto.randomUUID();
//         localStorage.setItem("userUUID", userUUID);
//     }

//     return userUUID;
// };

// =================== SUPABASE USER UUID ===================

let authenticatedUserUUID = session.user.id;

supabase.auth.onAuthStateChange((event, newSession) => {
    authenticatedUserUUID = newSession?.user?.id ?? null;
});

window.getUserUUID = function () {
    if (!authenticatedUserUUID) {
        throw new Error("KV Fit: No authenticated user UUID.");
    }

    return authenticatedUserUUID;
};

console.log("SUPABASE USER UUID:", getUserUUID());


console.log("USER UUID:", getUserUUID());

retrieveMyTrainingsButton.addEventListener("click", async () => {

    try {

        const { data: { session: currentSession }, error } =
            await supabase.auth.getSession();

        if (error || !currentSession) {
            throw new Error("KV Fit: Authentication required.");
        }

        const response = await fetch("/api/my-trainings", {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${currentSession.access_token}`
            }
        });

        
// OVDE DODAJEŠ PROVERU
if (!response.ok) {
    throw new Error("Failed to retrieve my trainings");
}

        const trainings = await response.json();

        console.log("✅ My trainings:", trainings);

        if (!Array.isArray(trainings) || trainings.length === 0) {

            alert("You don't have any trainings yet.");
            return;

        }

        // =====================================================
        // CLOSE POPUP / SHOW MAP
        // =====================================================

        document.getElementById("retrieveTrainingsPopup").style.display = "none";

        mapContent.style.display = "block";

        showMainButtons();


        // =====================================================
        // REMOVE PREVIOUS TRAINING MARKERS
        // =====================================================

        if (window.currentTrainingMarkers?.length) {

            window.currentTrainingMarkers.forEach(marker => {

                if (map.hasLayer(marker)) {
                    map.removeLayer(marker);
                }

            });

        }

        window.currentTrainingMarkers = [];


        // =====================================================
        // GROUP TRAININGS BY LOCATION
        // =====================================================

        const trainingGroups =
            groupTrainingsByLocation(trainings, 120);

        console.log(
            "📍 My training groups:",
            trainingGroups
        );


    // =====================================================
// CREATE MARKERS
// =====================================================

trainingGroups.forEach(group => {

    // =================================================
    // 1–6 TRAININGS
    // =================================================

    if (group.trainings.length <= 6) {

        const marker = L.marker(
            [
                group.latitude,
                group.longitude
            ],
            {
                icon: dumbbellIcon
            }
        );

        marker.options.trainingGroup = group;

        marker.addTo(map);


        // =============================================
        // 1 TRAINING → DIRECT SMALL POPUP
        // =============================================

        if (group.trainings.length === 1) {

            const t = group.trainings[0];

            marker.options.trainingData = t;

            marker.bindPopup(`

                <div class="training-item" data-id="${t.id}">

                    <b>
                        ${t.trainingName ||
                        translations[currentLanguage].unnamedTraining}
                    </b><br>

                    🏋️‍♂️
                    ${translations[currentLanguage]
                        .addTrainingPopupLabels.pushUps}:
                    ${t.pushUps || 0}<br>

                    💪
                    ${translations[currentLanguage]
                        .addTrainingPopupLabels.pullUps}:
                    ${t.pullUps || 0}<br>

                    🧍
                    ${translations[currentLanguage]
                        .addTrainingPopupLabels.sitUps}:
                    ${t.sitUps || 0}<br>

                    ⏱
                    ${translations[currentLanguage]
                        .addTrainingPopupLabels.duration}:
                    ${t.duration || 0} min

                </div>

            `);

            marker.on("popupopen", () => {

                const item =
                    marker.getPopup()
                    .getElement()
                    ?.querySelector(".training-item");

                if (item) {

                    item.onclick = () => {
                        openTrainingPopup(t);
                    };

                }

            });

        }


        // =============================================
        // 2–6 TRAININGS → SPIDER
        // =============================================

        else {

            marker.bindPopup(`
                <b>🏋️ Moji treninzi</b><br>
                Ukupno: ${group.trainings.length}<br><br>
                Klikni za prikaz
            `);

            marker.on("click", () => {

                if (map.hasLayer(marker)) {
                    map.removeLayer(marker);
                }

                window.currentTrainingMarkers =
                    window.currentTrainingMarkers.filter(
                        m => m !== marker
                    );

                createTrainingSpider(group);

            });

        }


        window.currentTrainingMarkers.push(marker);

    }


     // =================================================
    // 7+ TRAININGS
    // =================================================

    else {

        const marker = L.marker(
            [
                group.latitude,
                group.longitude
            ],
            {
                icon: dumbbellIcon
            }
        );

        marker.options.trainingGroup = group;

        marker.addTo(map);


        marker.on("click", () => {

            console.log(
                "🔥 MY TRAINING GROUP CLICKED",
                group.trainings.length
            );


            // =========================================
            // POSLEDNJIH 6 TRENINGA
            // =========================================

            const lastSix =
                group.trainings
                    .slice()
                    .sort(
                        (a, b) =>
                            new Date(b.created_at) -
                            new Date(a.created_at)
                    )
                    .slice(0, 6);


            let html = "";


            lastSix.forEach(training => {

                html += `

                    <div
                        class="training-item"
                        data-id="${training.id}"
                        style="cursor:pointer;"
                    >

                        <b>
                            ${
                                training.trainingName ||
                                "Training"
                            }
                        </b>

                        <br>

                        ${
                            training.userName ||
                            ""
                        }

                    </div>

                    <hr>

                `;

            });


            // =========================================
            // PRIKAŽI SVE TRENINGE
            // =========================================

            html += `

                <div id="showAllTrainingsContainer">

                    <button class="buttonCenter">

                        Prikaži svih ${group.trainings.length}

                    </button>

                </div>

            `;


            // =========================================
            // OTVORI REGULARNI KV FIT POPUP
            // =========================================

            const itemsElement = openMapGroupListPopup(
                "🏋️ Poslednjih 6 treninga",
                html
            );

            if (!itemsElement) return;


            // =========================================
            // KLIK NA POJEDINAČNI TRENING
            // =========================================

            itemsElement
                .querySelectorAll(".training-item")
                .forEach(item => {

                    item.addEventListener("click", () => {

                        const trainingId = item.dataset.id;

                        const training =
                            group.trainings.find(
                                t => t.id == trainingId
                            );

                        if (!training) return;

                        closeMapGroupList();

                        openTrainingPopup(training);

                    });

                });


            // =========================================
            // PRIKAŽI SVE TRENINGE
            // =========================================

            const button =
                itemsElement.querySelector(".buttonCenter");

            if (button) {

                button.addEventListener("click", () => {

                    trainingCurrentPage = 1;

                    showAllTrainings(
                        group,
                        marker
                    );

                });

            }

        });


        window.currentTrainingMarkers.push(marker);

    }

});



// =====================================================
// ERROR HANDLING
// =====================================================

    } catch (error) {

        console.error(
            "❌ Error retrieving my trainings:",
            error
        );

        alert("Failed to retrieve your trainings.");

    }

});

retrieveMyRoutesButton.addEventListener("click", async () => {

    try {

        const { data: { session: currentSession }, error } =
            await supabase.auth.getSession();

        if (error || !currentSession) {
            throw new Error("KV Fit: Authentication required.");
        }

        const response = await fetch("/api/my-routes", {
            method: "GET",
            headers: {
                "Authorization": `Bearer ${currentSession.access_token}`
            }
        });

        if (!response.ok) {
            throw new Error("Failed to retrieve my routes");
        }

        const routes = await response.json();

        console.log("🔎 COMPLETE MY ROUTES DATA:", routes);

        if (!Array.isArray(routes) || routes.length === 0) {

            alert("You don't have any routes yet.");
            return;

        }


        // =====================================================
        // 2. CLOSE POPUP / SHOW MAP
        // =====================================================

        document.getElementById("retrieveRoutesPopup").style.display = "none";

        mapContent.style.display = "block";

        showMainButtons();


        // =====================================================
        // 3. REMOVE PREVIOUS ROUTES
        // =====================================================

        if (window.currentRouteLayers?.length) {

            window.currentRouteLayers.forEach(layer => {

                if (map.hasLayer(layer)) {
                    map.removeLayer(layer);
                }

            });

        }

        window.currentRouteLayers = [];


        // =====================================================
        // 4. REMOVE PREVIOUS ROUTE MARKERS
        // =====================================================

        if (window.currentRouteMarkers?.length) {

            window.currentRouteMarkers.forEach(marker => {

                if (map.hasLayer(marker)) {
                    map.removeLayer(marker);
                }

            });

        }

        window.currentRouteMarkers = [];


        // =====================================================
        // 5. CREATE ROUTE POLYLINES
        //    ISTA LOGIKA KAO RETRIEVE ALL ROUTES
        // =====================================================

        routes.forEach(route => {

            if (!route.polyline || route.polyline === "[]") {

                console.warn(
                    "⚠️ Route has no polyline:",
                    route.id
                );

                return;

            }

            try {

                const latlngs = JSON.parse(route.polyline).map(c =>
                    L.latLng(c.lat, c.lng)
                );

                if (!latlngs.length) {

                    console.warn(
                        "⚠️ Empty route coordinates:",
                        route.id
                    );

                    return;

                }

                const poly = L.polyline(latlngs, {

                    color: "blue",
                    weight: 4,
                    opacity: 0.8,
                    interactive: true

                }).addTo(map);


                // Sačuvaj polyline uz rutu
                route._routePolyline = poly;


                // =================================================
                // Klik na poliliniju
                // =================================================

                poly.on("click", () => {

                    if (window.selectedPolyline) {

                        window.selectedPolyline.setStyle({

                            color: "blue",
                            weight: 4,
                            opacity: 0.8

                        });

                    }


                    poly.setStyle({

                        color: "#00ff88",
                        weight: 6,
                        opacity: 1

                    });


                    window.selectedPolyline = poly;


                    // Otvori detalje rute
                    const coords =
                        JSON.parse(route.polyline);


                    if (coords.length) {

                       L.popup({ className: 'routePopup' })
                            .setLatLng([
                                coords[0].lat,
                                coords[0].lng
                            ])
                            .setContent(
                                getRoutePopupContent(route)
                            )
                            .openOn(map);

                    }

                });


                window.currentRouteLayers.push(poly);

            } catch (error) {

                console.error(
                    "❌ Could not display my route:",
                    route,
                    error
                );

            }

        });


        // =====================================================
        // 6. GROUP ROUTES BY LOCATION
        //    ISTA FUNKCIJA KAO RETRIEVE ALL ROUTES
        // =====================================================

        const routeGroups =
            groupRoutesByLocation(routes, 120);


        // =====================================================
        // 7. CREATE MARKERS / SPIDER / POPUP / PAGINATION
        // =====================================================

        routeGroups.forEach(group => {


            // =================================================
            // 1–6 RUTA
            // =================================================

            if (group.routes.length <= 6) {

                const marker = L.marker(

                    [
                        group.latitude,
                        group.longitude
                    ],

                    {
                        icon: createRouteMarkerIcon(
                            group.routes.length
                        )
                    }

                );


                marker.addTo(map);

                marker.options.routeGroup = group;


                // =============================================
                // Klik na marker → spider
                // =============================================

                marker.on("click", () => {

                    // Ukloni originalni marker
                    if (map.hasLayer(marker)) {

                        map.removeLayer(marker);

                    }


                    // Ukloni iz aktivnih markera
                    window.currentRouteMarkers =
                        window.currentRouteMarkers.filter(
                            m => m !== marker
                        );


                    // Napravi spider
                    createRouteSpider(group);

                });


                window.currentRouteMarkers.push(marker);

            }



       // =================================================
// 7+ RUTA
// =================================================

else {

    const marker = L.marker(
        [
            group.latitude,
            group.longitude
        ],
        {
            icon: createRouteMarkerIcon(
                group.routes.length
            )
        }
    );

    marker.options.routeGroup = group;

    marker.addTo(map);

    // =============================================
    // Klik na marker → PRVI KV FIT POPUP
    // Poslednjih 6 ruta
    // =============================================

    marker.on("click", () => {

        console.log(
            "🔥 MY ROUTE GROUP CLICKED",
            group.routes.length
        );

        const lastSix = group.routes
            .slice()
            .sort(
                (a, b) =>
                    new Date(b.created_at) -
                    new Date(a.created_at)
            )
            .slice(0, 6);

        let html = "";

        lastSix.forEach(route => {

            html += `
                <div
                    class="route-item"
                    data-id="${route.id}"
                    style="cursor:pointer;"
                >
                    <b>
                        ${
                            route.routeName ||
                            translations[currentLanguage].unnamedRoute
                        }
                    </b>

                    <br>

                    🧭 ${
                        Number(route.distance || 0).toFixed(2)
                    } km
                </div>

                <hr>
            `;
        });

        html += `
            <div id="showAllRoutesContainer">
                <button class="buttonCenter">
                    Prikaži svih ${group.routes.length}
                </button>
            </div>
        `;

        const itemsElement = openMapGroupListPopup(
            "🏃‍♂️ Poslednjih 6 ruta",
            html
        );

        if (!itemsElement) return;

        // =============================================
        // Klik na pojedinačnu rutu
        // =============================================

        itemsElement
            .querySelectorAll(".route-item")
            .forEach(item => {

                item.addEventListener("click", () => {

                    const route = group.routes.find(
                        r => r.id == item.dataset.id
                    );

                    if (!route) return;

                    if (route._routePolyline) {

                        selectRoutePolyline(
                            route._routePolyline
                        );
                    }

                    const coords = JSON.parse(route.polyline);

                    if (coords.length) {

                        closeMapGroupList();

                        L.popup({
                            className: "routePopup"
                        })
                            .setLatLng([
                                coords[0].lat,
                                coords[0].lng
                            ])
                            .setContent(
                                getRoutePopupContent(route)
                            )
                            .openOn(map);
                    }
                });
            });

        // =============================================
        // Klik na "Prikaži svih N"
        // → DRUGI KV FIT POPUP SA PAGINACIJOM
        // =============================================

        const button =
            itemsElement.querySelector(".buttonCenter");

        if (button) {

            button.addEventListener("click", () => {

                routeCurrentPage = 1;

                showAllRoutes(group, marker);

            });
        }
    });

    window.currentRouteMarkers.push(marker);

}

        });


        // =====================================================
        // 8. FINAL LOG
        // =====================================================

        console.log(
            "📍 My routes displayed:",
            window.currentRouteLayers.length
        );

        console.log(
            "📍 My route groups:",
            routeGroups.length
        );

    } catch (error) {

        console.error(
            "❌ Error retrieving my routes:",
            error
        );

        alert("Failed to retrieve your routes.");

    }

});

document.getElementById("closeAddMusicPopupLink")?.addEventListener("click", function (e) {
    e.preventDefault();

    document.getElementById("addMusicPopup").style.display = "none";
});


document.getElementById("routeDetailsCloseLink")?.addEventListener("click", function (e) {
    e.preventDefault();

    document.getElementById("routeDetailsPopup").style.display = "none";
});

function closeAllPopupsAndMap() {
    const popupIds = [
        "addMusicPopup",
        "radioPopup",
        "addPlaylistPopup",
        "feedbackPopup",
        "retrieveRoutesPopup",
        "retrieveTrainingsPopup",
        "routeDetailsPopup",
        "usernamePopup"
    ];

    popupIds.forEach(id => {
        const popup = document.getElementById(id);
        if (popup) {
            popup.style.display = "none";
        }
    });

    const mapContainer = document.getElementById("map-content");

    if (mapContainer) {
        mapContainer.style.display = "none";
    }
}

radioDiskImage?.addEventListener("click", (event) => {
    event.stopPropagation();
    playBtn.click();
});

radioDiskImage?.addEventListener('click', () => {
    if (window.activePlayer === "custom") return;

    playBtn.dispatchEvent(new Event('click'));
});


document.addEventListener("DOMContentLoaded", function () {

    const container = document.getElementById("otherExercisesContainer");
    const list = document.getElementById("otherExercisesList");
    const addButton = document.getElementById("addOtherExerciseBtn");
    const addArea = document.getElementById("addOtherExerciseArea");

    const popup = document.getElementById("otherExercisesPopup");
    const popupList = document.getElementById("otherExercisesPopupList");

    if (!container || !list || !addButton || !addArea ||
        !popup || !popupList) {
        console.error("Other Exercises: Missing required HTML element.");
        return;
    }

    // KV FIT GOLD BACKGROUND
    const popupContent = popup.firstElementChild;

    if (popupContent) {
        popupContent.style.setProperty("background", "#f7cc68", "important");
        popupContent.style.position = "relative";
    }

    // TITLE
    const popupTitle = popup.querySelector("h2, h3");

    if (popupTitle) {
        popupTitle.style.fontSize = "35px";
    }

    // CREATE X CLOSE BUTTON
    let closeButton = document.getElementById("closeOtherExercisesPopup");

    if (!closeButton) {
        closeButton = document.createElement("button");
        closeButton.id = "closeOtherExercisesPopup";
        closeButton.type = "button";
    }

    // PLACE X BUTTON INSIDE POPUP CONTENT
    popupContent.appendChild(closeButton);

    // X BUTTON - EXACT REFERENCE STYLE
    closeButton.textContent = "X";

    closeButton.style.position = "absolute";
    closeButton.style.top = "10px";
    closeButton.style.right = "12px";
    closeButton.style.width = "25px";
    closeButton.style.height = "25px";
    closeButton.style.padding = "0";
    closeButton.style.margin = "0";
    closeButton.style.display = "flex";
    closeButton.style.alignItems = "center";
    closeButton.style.justifyContent = "center";
    closeButton.style.background = "#f5f5f5";
    closeButton.style.border = "1px solid #555555";
    closeButton.style.borderRadius = "0";
    closeButton.style.boxShadow = "1px 1px 2px rgba(0,0,0,0.5)";
    closeButton.style.color = "#777777";
    closeButton.style.fontFamily = "Arial, sans-serif";
    closeButton.style.fontSize = "14px";
    closeButton.style.fontWeight = "bold";
    closeButton.style.lineHeight = "1";
    closeButton.style.cursor = "pointer";
    closeButton.style.zIndex = "100";

    closeButton.setAttribute("aria-label", "Close popup");

    // ORIGINAL VIEW
    container.style.position = "relative";
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.overflow = "hidden";

    // EXERCISE LIST
    list.style.flex = "1 1 auto";
    list.style.minHeight = "0";
    list.style.overflowY = "auto";
    list.style.overflowX = "hidden";
    list.style.paddingBottom = "65px";
    list.style.boxSizing = "border-box";

    // FIRST ADD AREA
    addArea.style.position = "absolute";
    addArea.style.bottom = "0";
    addArea.style.left = "0";
    addArea.style.width = "100%";
    addArea.style.margin = "0";
    addArea.style.marginBottom = "1%";
    addArea.style.padding = "0";
    addArea.style.background = "transparent";
    addArea.style.zIndex = "5";
    addArea.style.display = "flex";
    addArea.style.justifyContent = "center";
    addArea.style.alignItems = "center";

    // SECOND ADD BUTTON
    let popupAddButton = document.getElementById("popupAddOtherExerciseBtn");

    if (!popupAddButton) {
        popupAddButton = document.createElement("button");
        popupAddButton.type = "button";
        popupAddButton.id = "popupAddOtherExerciseBtn";
        popupAddButton.className = "retrievePopupButton";
        popupAddButton.textContent = "+ Add";
        popupList.appendChild(popupAddButton);
    }

    // ADD BUTTON STYLE
    popupAddButton.style.width = "120px";
    popupAddButton.style.textAlign = "center";
    popupAddButton.style.marginLeft = "39%";

    // EXERCISE COUNT
    function getExerciseCount() {
        return list.querySelectorAll(".other-exercise-item").length;
    }

    // UPDATE VIEW
    function updateExerciseView() {
        list.style.overflowY = getExerciseCount() > 2 ? "auto" : "hidden";
        list.style.overflowX = "hidden";
    }

    // OPEN POPUP
    function openExercisesPopup() {
        popupList.insertBefore(list, popupAddButton);
        popup.style.display = "flex";
    }

    // CLOSE POPUP
    function closeExercisesPopup() {
        container.insertBefore(list, addArea);
        popup.style.display = "none";
        updateExerciseView();
    }

    // ADD EXERCISE + REPETITIONS
    function addExercise() {
        const row = document.createElement("div");
        row.className = "other-exercise-item";
        row.style.display = "flex";
        row.style.gap = "3px";
        row.style.marginBottom = "8px";
        row.style.alignItems = "center";
        row.style.width = "100%";

        row.innerHTML = `
            <input type="text"
                   class="trainingName otherExerciseName"
                   placeholder="Exercise"
                   style="
                       flex: 60 1 0;
                       width: 0;
                       min-width: 0;
                       height: 50px !important;
                       min-height: 50px !important;
                       margin: 0;
                       box-sizing: border-box;
                   ">

            <input type="number"
                   class="trainingName otherExerciseReps"
                   placeholder="Repetitions"
                   min="0"
                   style="
                       flex: 40 1 0;
                       width: 0;
                       min-width: 0;
                       height: 50px !important;
                       min-height: 50px !important;
                       margin: 0;
                       box-sizing: border-box;
                   ">

            <button type="button"
                    class="removeOtherExercise"
                    aria-label="Remove exercise"
                    style="
                       width: 24px;
                       height: 50px;
                       flex: 0 0 24px;
                       padding: 0;
                       margin: 0;
                       font-family: Georgia, serif;
                       font-size: 20px;
                       font-weight: 900;
                       line-height: 1;
                       color: #000000;
                       background: transparent;
                       border: none;
                       border-radius: 0;
                       box-shadow: none;
                       cursor: pointer;
                    ">X</button>
        `;

        row.querySelector(".removeOtherExercise").addEventListener("click", function () {
            row.remove();
            updateExerciseView();
        });

        const t = trainingTranslations[currentLanguage];

        row.querySelector(".otherExerciseName").placeholder =
            t.exercisePlaceholder;

        row.querySelector(".otherExerciseReps").placeholder =
            t.repetitionsPlaceholder;

        list.appendChild(row);
        updateExerciseView();
    }

    // FIRST ADD
    addButton.addEventListener("click", function () {
        openExercisesPopup();

        if (getExerciseCount() === 0) {
            addExercise();
        }
    });

    // SECOND ADD
    popupAddButton.addEventListener("click", function () {
        addExercise();
    });

    // CLOSE WITH X
    closeButton.addEventListener("click", closeExercisesPopup);

    // CLOSE LINK
    const closeLink = document.getElementById("closeOtherExercisesPopupLink");

    if (closeLink) {
        closeLink.addEventListener("click", function (event) {
            event.preventDefault();
            closeExercisesPopup();
        });
    }

    // CLICK OUTSIDE POPUP
    popup.addEventListener("click", function (event) {
        if (event.target === popup) {
            closeExercisesPopup();
        }
    });

    updateExerciseView();
});

// ======================================
// KV FIT - TRAINING CALORIES POPUP
// ======================================

let calculatedTrainingCalories = null;
let calculatedTrainingRestTime = 0;

// HTML elementi
const calculateTrainingCaloriesBtn =
    document.getElementById("calculateTrainingCaloriesBtn");

const restTimeCaloriesPopup =
    document.getElementById("restTimeCaloriesPopup");

const restTimeInput =
    document.getElementById("restTimeInput");

const confirmTrainingCaloriesBtn =
    document.getElementById("confirmTrainingCaloriesBtn");

const trainingCaloriesResult =
    document.getElementById("trainingCaloriesResult");


// 1. Otvaranje Rest Time popup-a
if (calculateTrainingCaloriesBtn) {

    calculateTrainingCaloriesBtn.addEventListener("click", function () {

        const duration = Number(
            document.getElementById("duration")?.value
        );

        if (!Number.isFinite(duration) || duration <= 0) {
            alert("Please enter a valid training duration.");
            return;
        }

        restTimeInput.value = "0";

        trainingCaloriesResult.style.display = "none";

        restTimeCaloriesPopup.style.display = "block";
    });
}


// 2. Obračun kalorija
if (confirmTrainingCaloriesBtn) {

    confirmTrainingCaloriesBtn.addEventListener("click", function () {

        const duration = Number(
            document.getElementById("duration")?.value
        );

        const restTime = Number(restTimeInput.value);

        // Provera vremena odmora
        if (
            !Number.isFinite(restTime) ||
            restTime < 0 ||
            restTime > duration
        ) {
            alert("Rest Time must be between 0 and total training duration.");
            return;
        }

        // Prikupljanje osnovnih vežbi
        const pushUps = Number(
            document.getElementById("pushUps")?.value || 0
        );

        const pullUps = Number(
            document.getElementById("pullUps")?.value || 0
        );

        // Legacy sitUps polje predstavlja Squats
        const squats = Number(
            document.getElementById("sitUps")?.value || 0
        );

        // Abdominal sit-ups
        const absCount = Number(
            document.getElementById("absCount")?.value || 0
        );


        // Prikupljanje Other Exercises
        const otherExercises = [];

        const exerciseNames = document.querySelectorAll(
            "#otherExercisesList .otherExerciseName"
        );

        const exerciseRepetitions = document.querySelectorAll(
            "#otherExercisesList .otherExerciseReps"
        );

        exerciseNames.forEach((nameInput, index) => {

            const exerciseName = nameInput.value.trim();

            const repetitions = Number(
                exerciseRepetitions[index]?.value || 0
            );

            if (exerciseName !== "") {

                otherExercises.push({
                    exercise: exerciseName,
                    repetitions: repetitions
                });

            }
        });


        // Pozivanje algoritma za kalorije
        const result = calculateTrainingCalories({

            duration: duration,
            restTime: restTime,

            pushUps: pushUps,
            pullUps: pullUps,

            sitUps: squats,
            absCount: absCount,

            otherExercises: otherExercises

        });


        // Provera rezultata
        if (!result) {
            alert("Unable to calculate calories. Please check your training data and body weight.");
            return;
        }


        // Čuvanje obračunatih vrednosti
        calculatedTrainingCalories = result.calories;
        calculatedTrainingRestTime = restTime;


        // Prikaz rezultata
      
const currentTranslations = trainingTranslations[currentLanguage];

trainingCaloriesResult.textContent =
    currentTranslations.estimatedCalories + ": " + result.calories + " kcal";

trainingCaloriesResult.style.display = "block";


        // Zatvaranje pomoćnih popup prozora
        restTimeCaloriesPopup.style.display = "none";

        const otherExercisesPopup =
            document.getElementById("otherExercisesPopup");

        if (otherExercisesPopup) {
            otherExercisesPopup.style.display = "none";
        }

    });
}

window.saveTraining = saveTraining;
window.initMap = initMap;
