const fetchJson = async (url) => {
    const response = await fetch(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`NOAA returned ${response.status}`);
    return response.json();
};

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

    try {
        const [kpRows, windRows, magneticRows, probabilityRows] =
            await Promise.allSettled([
                fetchJson("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json"),
                fetchJson("https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json"),
                fetchJson("https://services.swpc.noaa.gov/json/rtsw/rtsw_mag_1m.json"),
                fetchJson("https://services.swpc.noaa.gov/json/solar_probabilities.json"),
            ]);

        const kp = kpRows.status === "fulfilled" ? kpRows.value : [];
        const wind = windRows.status === "fulfilled" ? windRows.value : [];
        const magnetic = magneticRows.status === "fulfilled" ? magneticRows.value : [];
        const probabilities =
            probabilityRows.status === "fulfilled" ? probabilityRows.value : [];

        return sendJson(response, 200, {
            kp,
            wind,
            magnetic,
            probabilities,
            updatedAt: new Date().toISOString(),
        });
    } catch (error) {
        console.error("NOAA space-weather request failed:", error);
        return sendJson(response, 502, {
            error: "Space-weather data is temporarily unavailable.",
        });
    }
}
