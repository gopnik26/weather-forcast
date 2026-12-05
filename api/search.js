export default async function handler(request, response) {
    if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        response.status(405).json({ error: "Only GET requests are supported." });
        return;
    }

    const apiKey = process.env.WEATHERAPI_KEY;
    if (!apiKey) {
        response.status(500).json({
            error: "WEATHERAPI_KEY is not configured on Vercel.",
        });
        return;
    }

    const separator = request.url?.indexOf("?") ?? -1;
    const params = separator >= 0
        ? new URLSearchParams(request.url.slice(separator + 1))
        : new URLSearchParams();
    const query = (params.get("q") || "").trim();

    if (!query || query.length > 100) {
        response.status(400).json({ error: "Enter a valid city or location." });
        return;
    }

    try {
        const url = new URL("https://api.weatherapi.com/v1/search.json");
        url.searchParams.set("key", apiKey);
        url.searchParams.set("q", query);

        const providerResponse = await fetch(url, {
            headers: { Accept: "application/json" },
            signal: AbortSignal.timeout(10_000),
        });
        const data = await providerResponse.json();

        if (!providerResponse.ok) {
            response.status(providerResponse.status).json({
                error: data?.error?.message || "Location search failed.",
            });
            return;
        }

        response.setHeader("Cache-Control", "no-store");
        response.status(200).json(Array.isArray(data) ? data : []);
    } catch (error) {
        console.error("WeatherAPI location search failed:", error);
        response.status(502).json({
            error: "Location search is temporarily unavailable.",
        });
    }
}
