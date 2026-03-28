const DEFAULT_SETTINGS = {
  mode: "auto",
  manualTimeZone: "UTC",
  locale: ""
};

const modeEl = document.getElementById("mode");
const manualTimeZoneEl = document.getElementById("manualTimeZone");
const localeEl = document.getElementById("locale");
const saveButtonEl = document.getElementById("saveButton");
const resetButtonEl = document.getElementById("resetButton");
const statusEl = document.getElementById("status");
const effectiveTimeZoneEl = document.getElementById("effectiveTimeZone");
const timezoneListEl = document.getElementById("timezoneList");

function isValidTimeZone(timeZone) {
  if (!timeZone || typeof timeZone !== "string") {
    return false;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function getSystemTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function getEffectiveTimeZone(settings) {
  if (settings.mode === "manual" && isValidTimeZone(settings.manualTimeZone)) {
    return settings.manualTimeZone;
  }

  return getSystemTimeZone();
}

function updateManualTimezoneState() {
  manualTimeZoneEl.disabled = modeEl.value !== "manual";
}

function setStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? "#b91c1c" : "#065f46";
}

function setEffectiveTimezoneHint(settings) {
  effectiveTimeZoneEl.textContent = `Effective timezone: ${getEffectiveTimeZone(settings)}`;
}

function populateTimezoneList() {
  if (typeof Intl.supportedValuesOf !== "function") {
    return;
  }

  const timezones = Intl.supportedValuesOf("timeZone");

  for (const tz of timezones) {
    const option = document.createElement("option");
    option.value = tz;
    timezoneListEl.appendChild(option);
  }
}

async function loadSettings() {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  const settings = { ...DEFAULT_SETTINGS, ...stored };

  modeEl.value = settings.mode;
  manualTimeZoneEl.value = settings.manualTimeZone;
  localeEl.value = settings.locale;

  updateManualTimezoneState();
  setEffectiveTimezoneHint(settings);
}

async function saveSettings() {
  const nextSettings = {
    mode: modeEl.value,
    manualTimeZone: manualTimeZoneEl.value.trim(),
    locale: localeEl.value.trim()
  };

  if (nextSettings.mode === "manual" && !isValidTimeZone(nextSettings.manualTimeZone)) {
    setStatus("Invalid timezone. Use an IANA value such as Asia/Tokyo.", true);
    return;
  }

  await chrome.storage.sync.set(nextSettings);
  setStatus("Saved.");
  setEffectiveTimezoneHint(nextSettings);
}

async function resetSettings() {
  await chrome.storage.sync.set(DEFAULT_SETTINGS);
  await loadSettings();
  setStatus("Reset to defaults.");
}

modeEl.addEventListener("change", () => {
  updateManualTimezoneState();

  const previewSettings = {
    mode: modeEl.value,
    manualTimeZone: manualTimeZoneEl.value.trim(),
    locale: localeEl.value.trim()
  };

  setEffectiveTimezoneHint(previewSettings);
});

manualTimeZoneEl.addEventListener("input", () => {
  const previewSettings = {
    mode: modeEl.value,
    manualTimeZone: manualTimeZoneEl.value.trim(),
    locale: localeEl.value.trim()
  };

  setEffectiveTimezoneHint(previewSettings);
});

saveButtonEl.addEventListener("click", saveSettings);
resetButtonEl.addEventListener("click", resetSettings);

document.addEventListener("DOMContentLoaded", async () => {
  populateTimezoneList();
  await loadSettings();
});
