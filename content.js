(() => {
  const DEFAULT_SETTINGS = {
    mode: "auto",
    manualTimeZone: "UTC",
    locale: ""
  };

  const trackedNodeState = new WeakMap();
  let trackedElementState = new WeakMap();
  const trackedClockState = new WeakMap();

  const utcLikePatterns = [
    /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z\b/g,
    /\b\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)\b/gi,
    /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\s+\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\s+\d{2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)\b/gi,
    /\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{4}\s+\d{2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)\b/gi,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+\d{2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)\b/gi,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2},?\s+\d{4}\s+\d{2}:\d{2}(?::\d{2})?\s*(?:UTC|GMT)\b/gi,
    /\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?\+00:?00\b/g
  ];

  const fastGatePattern = /(?:\bUTC\b|\bGMT\b|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?:.*Z|\S*\+00:?00))/i;

  let settings = { ...DEFAULT_SETTINGS };
  let observer = null;

  const is24TimezonesHost = /(^|\.)24timezones\.com$/i.test(window.location.hostname);
  const is24TimezonesUtcPage = is24TimezonesHost && /\/utc\/?$/i.test(window.location.pathname);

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

  function getEffectiveTimeZone() {
    if (settings.mode === "manual" && isValidTimeZone(settings.manualTimeZone)) {
      return settings.manualTimeZone;
    }

    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  function buildFormatter() {
    const locale = settings.locale.trim() || undefined;

    return new Intl.DateTimeFormat(locale, {
      timeZone: getEffectiveTimeZone(),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "short"
    });
  }

  function normalizeCandidate(rawMatch) {
    const trimmed = rawMatch.trim();

    const yearlessMonthTime = trimmed.match(
      /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2}),?\s+(\d{2}:\d{2}(?::\d{2})?)\s*(UTC|GMT)$/i
    );
    if (yearlessMonthTime) {
      const [, month, day, time] = yearlessMonthTime;
      const year = new Date().getUTCFullYear();
      return `${month} ${day}, ${year} ${time} GMT`;
    }

    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed) && /\+00:?00$/.test(trimmed)) {
      return trimmed.replace(/\+00:?00$/, "Z");
    }

    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed) && /Z$/i.test(trimmed)) {
      return trimmed;
    }

    if (/\b(?:UTC|GMT)\b/i.test(trimmed) && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(trimmed)) {
      return trimmed
        .replace(/\s*(UTC|GMT)\s*$/i, "Z")
        .replace(" ", "T");
    }

    if (/\bUTC\b/i.test(trimmed)) {
      return trimmed.replace(/\bUTC\b/i, "GMT");
    }

    return trimmed;
  }

  function convertSingleMatch(rawMatch, formatter) {
    const candidate = normalizeCandidate(rawMatch);
    const epoch = Date.parse(candidate);

    if (Number.isNaN(epoch)) {
      return rawMatch;
    }

    return formatter.format(new Date(epoch));
  }

  function convertText(text) {
    if (!text || !fastGatePattern.test(text)) {
      return text;
    }

    let converted = text;
    const formatter = buildFormatter();

    for (const pattern of utcLikePatterns) {
      converted = converted.replace(pattern, (match) => convertSingleMatch(match, formatter));
    }

    return converted;
  }

  function convertUtcClockTextFor24Timezones(text, node) {
    if (!is24TimezonesHost || !node?.parentElement || !text) {
      return text;
    }

    const parentText = node.parentElement.textContent || "";
    const hasUtcContext = /\bUTC\b|協定世界時/i.test(parentText);
    if (!hasUtcContext) {
      return text;
    }

    const clockPattern = /\b(\d{1,2})\s*:\s*(\d{2})\s*:\s*(\d{2})\s*(AM|PM)\b/gi;
    if (!clockPattern.test(text)) {
      return text;
    }

    clockPattern.lastIndex = 0;

    const locale = settings.locale.trim() || undefined;

    return text.replace(clockPattern, (_match, hh, mm, ss, ampm) => {
      let hours = Number.parseInt(hh, 10);
      const minutes = Number.parseInt(mm, 10);
      const seconds = Number.parseInt(ss, 10);

      if (Number.isNaN(hours) || Number.isNaN(minutes) || Number.isNaN(seconds)) {
        return _match;
      }

      const isPm = String(ampm).toUpperCase() === "PM";
      if (isPm && hours < 12) {
        hours += 12;
      }
      if (!isPm && hours === 12) {
        hours = 0;
      }

      // This clock is UTC-based on 24timezones UTC pages; convert using current UTC date.
      const nowUtc = new Date();
      const utcClockDate = new Date(
        Date.UTC(
          nowUtc.getUTCFullYear(),
          nowUtc.getUTCMonth(),
          nowUtc.getUTCDate(),
          hours,
          minutes,
          seconds
        )
      );

      return new Intl.DateTimeFormat(locale, {
        timeZone: getEffectiveTimeZone(),
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZoneName: "short"
      }).format(utcClockDate);
    });
  }

  function toTwoDigits(value) {
    return String(value).padStart(2, "0");
  }

  function parseClockSource(source) {
    const match = source.match(/^(\d{1,2}):(\d{2}):(\d{2})(AM|PM)?$/i);
    if (!match) {
      return null;
    }

    let hours = Number.parseInt(match[1], 10);
    const minutes = Number.parseInt(match[2], 10);
    const seconds = Number.parseInt(match[3], 10);
    const ampm = match[4] ? match[4].toUpperCase() : "";

    if ([hours, minutes, seconds].some((v) => Number.isNaN(v))) {
      return null;
    }

    if (ampm) {
      if (ampm === "PM" && hours < 12) {
        hours += 12;
      }
      if (ampm === "AM" && hours === 12) {
        hours = 0;
      }
    }

    if (hours > 23 || minutes > 59 || seconds > 59) {
      return null;
    }

    return { hours, minutes, seconds };
  }

  function convert24TimezonesCityClock() {
    if (!is24TimezonesUtcPage) {
      return;
    }

    const clock = document.getElementById("cityClock");
    if (!clock) {
      return;
    }

    const spans = Array.from(clock.children).filter((el) => el.tagName === "SPAN");
    if (spans.length < 3) {
      return;
    }

    const hoursText = (spans[0].textContent || "").trim();
    const minutesText = (spans[1].textContent || "").trim();
    const secondsText = (spans[2].textContent || "").trim();
    const sup = Array.from(clock.children).find((el) => el.tagName === "SUP") || null;
    const ampmText = (sup?.textContent || "").trim().toUpperCase();

    const raw = `${hoursText}:${minutesText}:${secondsText}${ampmText}`;

    const tracked = trackedClockState.get(clock);
    let source = raw;
    if (tracked && raw === tracked.rendered) {
      source = tracked.source;
    }

    const parsed = parseClockSource(source);
    if (!parsed) {
      return;
    }

    const nowUtc = new Date();
    const utcDate = new Date(
      Date.UTC(
        nowUtc.getUTCFullYear(),
        nowUtc.getUTCMonth(),
        nowUtc.getUTCDate(),
        parsed.hours,
        parsed.minutes,
        parsed.seconds
      )
    );

    const locale = settings.locale.trim() || undefined;
    const parts = new Intl.DateTimeFormat(locale, {
      timeZone: getEffectiveTimeZone(),
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZoneName: "short"
    }).formatToParts(utcDate);

    const partValue = (type) => parts.find((p) => p.type === type)?.value || "";
    const localHour = partValue("hour");
    const localMinute = partValue("minute");
    const localSecond = partValue("second");
    const localZone = partValue("timeZoneName") || getEffectiveTimeZone();

    if (!localHour || !localMinute || !localSecond) {
      return;
    }

    spans[0].textContent = toTwoDigits(localHour);
    spans[1].textContent = toTwoDigits(localMinute);
    spans[2].textContent = toTwoDigits(localSecond);

    if (sup) {
      sup.textContent = localZone;
    }

    trackedClockState.set(clock, {
      source,
      rendered: `${toTwoDigits(localHour)}:${toTwoDigits(localMinute)}:${toTwoDigits(localSecond)}${localZone}`
    });
  }

  function shouldSkipTextNode(node) {
    if (!node || !node.parentElement) {
      return true;
    }

    if (node.nodeValue.length > 20000) {
      return true;
    }

    const tagName = node.parentElement.tagName;

    if (!tagName) {
      return false;
    }

    if (node.parentElement.isContentEditable) {
      return true;
    }

    return ["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION", "CODE", "PRE"].includes(tagName);
  }

  function processTextNode(node) {
    if (shouldSkipTextNode(node)) {
      return;
    }

    const tracked = trackedNodeState.get(node);
    const currentValue = node.nodeValue;

    if (tracked && currentValue !== tracked.rendered && currentValue === tracked.source) {
      return;
    }

    let source = currentValue;
    if (tracked) {
      source = currentValue === tracked.rendered ? tracked.source : currentValue;
    }

    let rendered = convertText(source);
    if (rendered === source) {
      rendered = convertUtcClockTextFor24Timezones(source, node);
    }
    trackedNodeState.set(node, { source, rendered });

    if (currentValue !== rendered) {
      node.nodeValue = rendered;
    }
  }

  function shouldSkipCompositeElement(element) {
    if (!element || element.nodeType !== Node.ELEMENT_NODE) {
      return true;
    }

    if (element.childElementCount === 0) {
      return true;
    }

    if (
      ["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT", "OPTION", "CODE", "PRE"].includes(element.tagName)
    ) {
      return true;
    }

    if (element.isContentEditable) {
      return true;
    }

    const text = element.textContent || "";
    if (!text || text.length > 160) {
      return true;
    }

    if (!fastGatePattern.test(text)) {
      return true;
    }

    if (element.querySelector("a, button, input, textarea, select, code, pre")) {
      return true;
    }

    return false;
  }

  function processCompositeElement(element) {
    if (shouldSkipCompositeElement(element)) {
      return;
    }

    const tracked = trackedElementState.get(element);
    const currentValue = element.textContent || "";

    if (tracked && currentValue !== tracked.rendered && currentValue === tracked.source) {
      return;
    }

    let source = currentValue;
    if (tracked) {
      source = currentValue === tracked.rendered ? tracked.source : currentValue;
    }

    const rendered = convertText(source);
    trackedElementState.set(element, { source, rendered });

    if (currentValue !== rendered) {
      element.textContent = rendered;
    }
  }

  function processCompositeElements(root) {
    if (!root || (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE)) {
      return;
    }

    if (root.nodeType === Node.ELEMENT_NODE) {
      processCompositeElement(root);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();

    while (node) {
      processCompositeElement(node);
      node = walker.nextNode();
    }
  }

  function processSubtree(root) {
    if (!root) {
      return;
    }

    if (root.nodeType === Node.TEXT_NODE) {
      processTextNode(root);
      return;
    }

    if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) {
      return;
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();

    while (node) {
      processTextNode(node);
      node = walker.nextNode();
    }

    processCompositeElements(root);
    convert24TimezonesCityClock();
  }

  let pendingMutations = [];
  let flushTimer = null;

  function disconnectObserver() {
    if (observer) {
      observer.disconnect();
    }
  }

  function reconnectObserver() {
    if (observer) {
      observer.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        characterData: true
      });
    }
  }

  function flushMutations() {
    flushTimer = null;
    if (pendingMutations.length === 0) return;

    const mutations = pendingMutations;
    pendingMutations = [];

    disconnectObserver();

    for (const mutation of mutations) {
      if (mutation.type === "characterData") {
        processTextNode(mutation.target);
      }

      if (mutation.type === "childList") {
        for (const node of mutation.addedNodes) {
          processSubtree(node);
        }
      }
    }

    reconnectObserver();
  }

  function queueMutations(mutationList) {
    pendingMutations.push(...mutationList);
    if (flushTimer !== null) clearTimeout(flushTimer);
    flushTimer = setTimeout(flushMutations, 80);
  }

  async function loadSettings() {
    const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS);
    settings = { ...DEFAULT_SETTINGS, ...stored };
  }

  function setupObservers() {
    if (observer) {
      observer.disconnect();
    }

    observer = new MutationObserver(queueMutations);

    reconnectObserver();
  }

  function setupStorageListener() {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== "sync") {
        return;
      }

      for (const [key, change] of Object.entries(changes)) {
        settings[key] = change.newValue;
      }

      trackedElementState = new WeakMap();
      disconnectObserver();
      processSubtree(document.body);
      reconnectObserver();
    });
  }

  async function init() {
    try {
      await loadSettings();
      processSubtree(document.body || document.documentElement);
      setupObservers();
      setupStorageListener();
    } catch (err) {
      console.warn("[Time to Local]", err);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
