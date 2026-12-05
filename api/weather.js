const WEATHER_API_URL = "https://api.weatherapi.com/v1/forecast.json";

function sendJson(response, status, value) {
    response.status(status);
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.send(value);
}

export default async function handler(request, response) {
    if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        return sendJson(response, 405, { error: "Only GET requests are supported." });
    }

    if (request.url?.startsWith("/api/health")) {
        return sendJson(response, 200, { status: "ok" });
    }

    const apiKey = process.env.WEATHERAPI_KEY;
    if (!apiKey) {
        return sendJson(response, 500, {
            error: "WEATHERAPI_KEY is not configured on Vercel.",
        });
    }

    let city = "Kyiv";
    const separator = request.url?.indexOf("?") ?? -1;
    if (separator >= 0) {
        const params = new URLSearchParams(request.url.slice(separator + 1));
        city = (params.get("city") || "Kyiv").trim();
    }

    if (!city || city.length > 100 || /[\r\n]/.test(city)) {
        return sendJson(response, 400, { error: "Enter a valid city or location." });
    }

    const url = new URL(WEATHER_API_URL);
    url.searchParams.set("key", apiKey);
    url.searchParams.set("q", city);
    url.searchParams.set("days", "7");
    url.searchParams.set("aqi", "yes");
    url.searchParams.set("alerts", "no");

    try {
        const weatherResponse = await fetch(url, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(20_000),
        });

        const data = await weatherResponse.json();
        if (!weatherResponse.ok) {
            const providerMessage = data?.error?.message;
            const providerCode = data?.error?.code;
            const message = providerMessage
                ? `WeatherAPI error${providerCode ? ` ${providerCode}` : ""}: ${providerMessage}`
                : `WeatherAPI request failed with status ${weatherResponse.status}.`;
            return sendJson(response, 502, { error: message });
        }

        return sendJson(response, 200, data);
    } catch (error) {
        console.error("WeatherAPI request failed:", error);
        return sendJson(response, 502, {
            error: "WeatherAPI request failed. Check the API key, location, account plan, and network.",
        });
    }
}
