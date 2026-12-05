function updateUvIndex(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new TypeError("UV Index must be a non-negative number.");
    }

    const card = document.querySelector(".uv-index-card");
    const segments = card.querySelectorAll(".uv-index-bar .dop-info-seg");
    const filledCount = Math.min(segments.length, Math.floor(value));

    card.querySelector(".dop-info-value").textContent = String(value);
    card.querySelector(".uv-index-bar").setAttribute("aria-valuenow", String(Math.min(segments.length, value)));
    segments.forEach((segment, index) => {
        segment.classList.toggle("is-filled", index < filledCount);
    });
    const level = value <= 2
        ? { label: "Low", badge: "badge-green", note: "Sun protection is not usually needed." }
        : value <= 5
            ? { label: "Moderate", badge: "badge-amber", note: "Protection recommended outdoors." }
            : value <= 7
                ? { label: "High", badge: "badge-coral", note: "Protection needed during midday hours." }
                : value <= 10
                    ? { label: "Very high", badge: "badge-coral", note: "Extra protection needed outdoors." }
                    : { label: "Extreme", badge: "badge-coral", note: "Avoid direct sun when possible." };
    const badge = card.querySelector(".metric-badge");
    badge.textContent = level.label;
    badge.classList.remove("badge-green", "badge-amber", "badge-coral");
    badge.classList.add(level.badge);
    card.querySelector(".metric-note").textContent = level.note;
}

window.updateUvIndex = updateUvIndex;
updateUvIndex(Number(document.querySelector(".uv-index-card").dataset.uvIndex));

function updateHumidity(value) {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new RangeError("Humidity must be a number from 0 to 100.");
    }

    const card = document.querySelector(".humidity-card");
    const water = card.querySelector(".humidity-water");
    const waterTop = 110 * (1 - value / 100);

    water.setAttribute("y", waterTop.toFixed(2));
    water.setAttribute("height", (110 - waterTop).toFixed(2));
    card.dataset.humidity = String(value);
    card.querySelector(".humidity-value").textContent = String(value);
    card.querySelector(".humidity-drop").setAttribute("aria-valuenow", String(value));
}

window.updateHumidity = updateHumidity;
updateHumidity(Number(document.querySelector(".humidity-card").dataset.humidity));

const kyivTimeZone = "Europe/Kyiv";

function getKyivMinutes(date, timeZone = kyivTimeZone) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);
    const hour = Number(parts.find(part => part.type === "hour").value);
    const minute = Number(parts.find(part => part.type === "minute").value);
    return hour * 60 + minute;
}

function parseSunTime(value, timeZone = kyivTimeZone) {
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) throw new TypeError("Sunrise and sunset dates must be valid.");
        return getKyivMinutes(value, timeZone);
    }

    if (typeof value !== "string") {
        throw new TypeError("Sunrise and sunset must be time strings or Date objects.");
    }

    const hasTimeZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
    if (hasTimeZone) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) throw new TypeError("Sunrise and sunset dates must be valid.");
        return getKyivMinutes(date, timeZone);
    }

    const time = value.match(/(?:T|\s|^)(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
    if (!time) throw new TypeError("Use HH:mm or an ISO date-time for sunrise and sunset.");

    let hour = Number(time[1]);
    const minute = Number(time[2]);
    const meridiem = time[3] && time[3].toUpperCase();
    if (meridiem) {
        if (hour < 1 || hour > 12) throw new RangeError("Sunrise and sunset times must be valid.");
        hour = hour % 12 + (meridiem === "PM" ? 12 : 0);
    } else if (hour > 23) {
        throw new RangeError("Sunrise and sunset times must be valid.");
    }
    if (minute > 59) throw new RangeError("Sunrise and sunset times must be valid.");
    return hour * 60 + minute;
}

function formatSunTime(minutes) {
    const normalized = ((minutes % 1440) + 1440) % 1440;
    const hour = Math.floor(normalized / 60);
    const minute = normalized % 60;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatDuration(minutes) {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
}

function updateSunPosition(sunrise, sunset, now = new Date(), timeZone = kyivTimeZone) {
    const sunriseMinutes = parseSunTime(sunrise, timeZone);
    const sunsetMinutes = parseSunTime(sunset, timeZone);
    const currentMinutes = now instanceof Date ? getKyivMinutes(now, timeZone) : parseSunTime(now, timeZone);
    const wrapsMidnight = sunsetMinutes <= sunriseMinutes;
    const endMinutes = wrapsMidnight ? sunsetMinutes + 1440 : sunsetMinutes;
    const adjustedNow = wrapsMidnight && currentMinutes < sunriseMinutes
        ? currentMinutes + 1440
        : currentMinutes;
    const daylightMinutes = endMinutes - sunriseMinutes;
    const progress = Math.max(0, Math.min(1, (adjustedNow - sunriseMinutes) / daylightMinutes));
    const angle = Math.PI * (1 - progress);
    const x = 200 + 172 * Math.cos(angle);
    const y = 140 - 115 * Math.sin(angle);

    const card = document.querySelector(".sunrise-card");
    const sun = card.querySelector(".sun-position");
    sun.setAttribute("cx", x.toFixed(2));
    sun.setAttribute("cy", y.toFixed(2));
    card.dataset.sunrise = String(sunrise);
    card.dataset.sunset = String(sunset);
    card.dataset.timezone = timeZone;
    card.querySelector(".sunrise-time").textContent = formatSunTime(sunriseMinutes);
    card.querySelector(".sunset-time").textContent = formatSunTime(sunsetMinutes);
    card.querySelector(".daylight-duration").textContent = `${formatDuration(daylightMinutes)} daylight`;

    let countdownLabel;
    let countdownMinutes;
    if (currentMinutes < sunriseMinutes) {
        countdownLabel = "Sunrise in";
        countdownMinutes = sunriseMinutes - currentMinutes;
    } else if (currentMinutes < sunsetMinutes) {
        countdownLabel = "Sunset in";
        countdownMinutes = sunsetMinutes - currentMinutes;
    } else {
        countdownLabel = "Sunrise in";
        countdownMinutes = 1440 - currentMinutes + sunriseMinutes;
    }
    card.querySelector(".sun-countdown-label").textContent = countdownLabel;
    card.querySelector(".sun-countdown-value").textContent = formatDuration(countdownMinutes);
}

window.updateSunPosition = updateSunPosition;

const sunriseCard = document.querySelector(".sunrise-card");
const updateCurrentSunPosition = () => updateSunPosition(
    sunriseCard.dataset.sunrise,
    sunriseCard.dataset.sunset,
    new Date(),
    sunriseCard.dataset.timezone || kyivTimeZone,
);
updateCurrentSunPosition();
window.setInterval(updateCurrentSunPosition, 60_000);

function setWeatherStatus(label, message = "") {
    const status = document.querySelector(".main-info-live");
    const error = document.querySelector(".weather-error");
    status.textContent = label;
    status.classList.toggle("is-error", Boolean(message));
    status.title = message;
    error.textContent = message;
    error.hidden = !message;
}

function rounded(value, digits = 0) {
    return Number(value).toFixed(digits).replace(/\.0+$/, "");
}

function compassDirection(degrees) {
    const directions = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    const normalized = ((degrees % 360) + 360) % 360;
    return directions[Math.round(normalized / 22.5) % directions.length];
}

function iconUrl(path) {
    const url = new URL(path.startsWith("//") ? `https:${path}` : path);
    if (url.protocol !== "https:" || url.hostname !== "cdn.weatherapi.com") {
        throw new TypeError("Weather provider returned an unsupported icon URL.");
    }
    return url.href;
}

function updateForecast(forecastDays) {
    const rows = document.querySelectorAll(".week-row");
    const days = forecastDays.slice(0, rows.length);
    document.querySelector(".week-title").textContent = `${days.length}-day forecast`;
    const lows = days.map(day => day.day.mintemp_c);
    const highs = days.map(day => day.day.maxtemp_c);
    const low = Math.min(...lows);
    const high = Math.max(...highs);
    const totalRange = high - low;

    rows.forEach((row, index) => {
        const day = days[index];
        row.hidden = !day;
        if (!day) return;

        const dateParts = day.date.split("-").map(Number);
        const date = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);
        row.querySelector(".week-day").textContent = index === 0
            ? "Today"
            : new Intl.DateTimeFormat("en", { weekday: "short" }).format(date);
        row.querySelector(".week-percent").textContent = `${day.day.daily_chance_of_rain}%`;
        row.querySelector(".week-temp-min").textContent = `${rounded(day.day.mintemp_c)}°`;
        row.querySelector(".week-temp-max").textContent = `${rounded(day.day.maxtemp_c)}°`;

        let icon = row.querySelector(".week-icon");
        if (icon.tagName !== "IMG") {
            const image = document.createElement("img");
            image.className = "week-icon";
            image.alt = "";
            icon.replaceWith(image);
            icon = image;
        }
        icon.src = iconUrl(day.day.condition.icon);
        icon.alt = day.day.condition.text;

        const fill = row.querySelector(".week-temp-fill");
        const width = totalRange === 0 ? 100 : (day.day.maxtemp_c - day.day.mintemp_c) / totalRange * 100;
        const offset = totalRange === 0 ? 0 : (day.day.mintemp_c - low) / totalRange * 100;
        fill.style.marginLeft = `${offset}%`;
        fill.style.width = `${Math.max(width, 3)}%`;
    });
}

function updateHourlyForecast(forecastDays, currentEpoch) {
    const hours = forecastDays
        .flatMap(day => day.hour)
        .filter(hour => hour.time_epoch >= currentEpoch)
        .slice(0, document.querySelectorAll(".today-item").length);
    const emptyState = document.querySelector(".today-empty");
    emptyState.hidden = hours.length > 0;
    emptyState.textContent = hours.length
        ? ""
        : "WeatherAPI returned no hourly forecast data.";

    document.querySelectorAll(".today-item").forEach((item, index) => {
        const hour = hours[index];
        item.hidden = !hour;
        if (!hour) return;

        item.querySelector(".today-time").textContent = hour.time.slice(-5);
        item.querySelector(".today-percent").textContent = `${hour.chance_of_rain}%`;
        item.querySelector(".today-temp").textContent = `${rounded(hour.temp_c)}°`;

        let icon = item.querySelector(".today-icon");
        if (icon.tagName.toLowerCase() === "svg") {
            const image = document.createElement("img");
            image.className = "weather-hour-icon";
            image.alt = "";
            icon.replaceWith(image);
            icon = image;
        }
        icon.src = iconUrl(hour.condition.icon);
        icon.alt = hour.condition.text;
    });
    updateHourlyNavigation();
}

const hourlyList = document.querySelector(".today-list");
const hourlyPrevButton = document.querySelector(".today-prev");
const hourlyNextButton = document.querySelector(".today-next");

function updateHourlyNavigation() {
    const maxScroll = hourlyList.scrollWidth - hourlyList.clientWidth;
    hourlyPrevButton.disabled = hourlyList.scrollLeft <= 1;
    hourlyNextButton.disabled = maxScroll <= 1 || hourlyList.scrollLeft >= maxScroll - 1;
}

function clearHourlyForecast(message = "Loading hourly forecast…") {
    document.querySelectorAll(".today-item").forEach(item => {
        item.hidden = true;
        item.querySelector(".today-time").textContent = "";
        item.querySelector(".today-percent").textContent = "";
        item.querySelector(".today-temp").textContent = "";
    });
    const emptyState = document.querySelector(".today-empty");
    emptyState.textContent = message;
    emptyState.hidden = false;
    updateHourlyNavigation();
}

function updateAirQuality(airQuality) {
    const card = document.querySelector(".air-quality-card");
    const labels = ["Good", "Moderate", "Unhealthy for sensitive groups", "Unhealthy", "Very unhealthy", "Hazardous"];
    const classes = ["badge-green", "badge-amber", "badge-amber", "badge-coral", "badge-coral", "badge-coral"];
    const badge = card.querySelector(".metric-card-head .metric-badge");
    if (!airQuality || !Number.isFinite(Number(airQuality["us-epa-index"]))) {
        badge.textContent = "Unavailable";
        badge.classList.remove("badge-green", "badge-amber", "badge-coral");
        badge.classList.add("badge-neutral");
        card.querySelector(".aqi-reading .metric-value").textContent = "—";
        card.querySelector(".aqi-reading > span").textContent = "Air quality data unavailable";
        card.querySelector(".aqi-scale").setAttribute("aria-label", "Air quality data unavailable");
        card.querySelector(".metric-note").textContent = "Not included in the API response or current plan.";
        return;
    }

    const index = Number(airQuality["us-epa-index"]);
    const value = Math.max(1, Math.min(6, index));

    badge.textContent = labels[value - 1];
    badge.classList.remove("badge-green", "badge-amber", "badge-coral", "badge-neutral");
    badge.classList.add(classes[value - 1]);
    card.querySelector(".aqi-reading .metric-value").textContent = String(index);
    card.querySelector(".aqi-reading > span").textContent = `PM2.5 · ${rounded(airQuality.pm2_5)} µg/m³`;
    card.querySelector(".aqi-scale i").style.left = `${(value - 1) / 5 * 100}%`;
    card.querySelector(".aqi-scale").setAttribute("aria-label", `Air quality: ${labels[value - 1]}`);
    card.querySelector(".metric-note").textContent = `${labels[value - 1]}. US EPA air quality index.`;
}

function updateWeatherDashboard(data) {
    if (!data.current || !data.location || !data.forecast || !Array.isArray(data.forecast.forecastday) || !data.forecast.forecastday.length) {
        throw new TypeError("Weather API response is missing current conditions or forecast data.");
    }

    const current = data.current;
    const location = data.location;
    const forecastDays = data.forecast.forecastday;
    const currentDay = forecastDays[0];
    const windSpeed = current.wind_kph / 3.6;
    const windCard = document.querySelector(".wind-card");

    document.querySelector(".main-info-city").textContent = location.name;
    document.querySelector(".main-info-region").lastChild.textContent =
        `${location.country} · ${Number(location.lat).toFixed(2)}°, ${Number(location.lon).toFixed(2)}°`;
    document.querySelector(".main-info-temp").textContent = `${rounded(current.temp_c)}°`;
    document.querySelector(".main-info-desc").textContent = current.condition.text;
    document.querySelector(".main-info-extra").textContent = `Feels like ${rounded(current.feelslike_c)}°`;
    document.querySelector(".main-info-date-value").textContent =
        new Intl.DateTimeFormat("en", {
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
            timeZone: location.tz_id,
        }).format(new Date(current.last_updated_epoch * 1000));

    const mainPills = document.querySelectorAll(".main-info-pill");
    mainPills[0].textContent = `💧 ${current.humidity}% humidity`;
    mainPills[1].textContent = `💨 ${rounded(current.wind_kph, 1)} km/h wind`;

    updateUvIndex(Number(current.uv));
    updateHumidity(Number(current.humidity));
    updateSunPosition(currentDay.astro.sunrise, currentDay.astro.sunset, new Date(), location.tz_id);

    document.querySelector(".wind-speed-value").textContent = rounded(windSpeed, 1);
    windCard.querySelector(".metric-card-head .metric-badge").textContent =
        windSpeed < 5 ? "Light breeze" : windSpeed < 10 ? "Moderate breeze" : "Strong wind";
    windCard.querySelector(".badge-amber").textContent = `Gusts ${rounded(current.gust_kph / 3.6, 1)} m/s`;
    const windToDegree = (current.wind_degree + 180) % 360;
    const windToDirection = compassDirection(windToDegree);
    windCard.querySelector(".wind-layout .metric-note").textContent = `Toward ${windToDirection} · ${windToDegree}°`;
    windCard.querySelector(".wind-compass").setAttribute("aria-label", `Wind blows toward ${windToDirection}`);
    windCard.querySelector(".compass-needle").style.transform =
        `translate(-50%, -50%) rotate(${windToDegree - 90}deg)`;

    const humidityCard = document.querySelector(".humidity-card");
    humidityCard.querySelector(".badge-blue").textContent = `Dew point ${rounded(current.dewpoint_c)}°`;
    humidityCard.querySelector(".metric-note").textContent = "Current relative humidity.";

    const pressureCard = document.querySelector(".pressure-card");
    pressureCard.querySelector(".gauge-pressure").textContent = rounded(current.pressure_mb);
    pressureCard.querySelector(".pressure-details .metric-badge").textContent = "Current";
    pressureCard.querySelector(".pressure-details .metric-badge").classList.remove("badge-amber");
    pressureCard.querySelector(".pressure-details .metric-badge").classList.add("badge-neutral");
    pressureCard.querySelector(".pressure-delta").textContent = "Current reading";
    pressureCard.querySelector(".pressure-details .metric-note").textContent = "Atmospheric pressure.";

    const visibilityCard = document.querySelector(".visibility-card");
    const visibility = Number(current.vis_km);
    visibilityCard.querySelector(".visibility-value").textContent = rounded(visibility);
    const visibilityLabel = visibility >= 10 ? "Good" : visibility >= 4 ? "Moderate" : "Low";
    visibilityCard.querySelector(".metric-card-head .metric-badge").textContent = visibilityLabel;
    visibilityCard.querySelector(".visibility-card .metric-note").textContent = `${visibilityLabel} visibility.`;
    visibilityCard.querySelectorAll(".visibility-bars i").forEach((bar, index) => {
        bar.style.background = index < Math.ceil(Math.min(visibility, 20) / 2) ? "#26bdec" : "transparent";
    });

    updateAirQuality(current.air_quality);
    updateForecast(forecastDays);
    updateHourlyForecast(forecastDays, location.localtime_epoch || current.last_updated_epoch);
}

let weatherRequestId = 0;

hourlyPrevButton.addEventListener("click", () => {
    hourlyList.scrollBy({ left: -hourlyList.clientWidth * 0.8, behavior: "smooth" });
});
hourlyNextButton.addEventListener("click", () => {
    hourlyList.scrollBy({ left: hourlyList.clientWidth * 0.8, behavior: "smooth" });
});
hourlyList.addEventListener("scroll", updateHourlyNavigation, { passive: true });
window.addEventListener("resize", updateHourlyNavigation);
clearHourlyForecast();
updateHourlyNavigation();

async function loadWeather(city = "Kyiv") {
    const requestId = ++weatherRequestId;
    setWeatherStatus("Loading");

    try {
        const response = await fetch(`/api/weather?city=${encodeURIComponent(city)}`);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Weather server returned ${response.status}.`);
        if (requestId !== weatherRequestId) return;

        updateWeatherDashboard(data);
        setWeatherStatus("Live");
    } catch (error) {
        if (requestId !== weatherRequestId) return;
        clearHourlyForecast();
        console.error("Weather update failed:", error);
        setWeatherStatus("API error", error.message);
    }
}

window.loadWeather = loadWeather;

document.querySelector(".search-form").addEventListener("submit", event => {
    event.preventDefault();
    const city = document.querySelector(".search-input").value.trim();
    if (city) loadWeather(city);
});

document.querySelector(".location-btn").addEventListener("click", () => {
    if (!navigator.geolocation) {
        setWeatherStatus("API error", "Location access is not available in this browser.");
        return;
    }

    setWeatherStatus("Locating");
    navigator.geolocation.getCurrentPosition(
        position => loadWeather(`${position.coords.latitude},${position.coords.longitude}`),
        () => setWeatherStatus("API error", "Location permission was denied or could not be determined."),
        { timeout: 10000 },
    );
});

loadWeather();
window.setInterval(() => loadWeather(document.querySelector(".main-info-city").textContent), 10 * 60_000);
document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
        loadWeather(document.querySelector(".main-info-city").textContent);
    }
});