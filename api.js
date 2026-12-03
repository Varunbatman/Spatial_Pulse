async function request(url, init) {
    const res = await fetch(url, init);
    const data = await res.json().catch(() => ({}));
    if (!res.ok)
        throw new Error(data.error ?? `Request failed (${res.status})`);
    return data;
}
const post = (body) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
});
export const api = {
    getPings: (limit = 100000) => request(`/api/pings?limit=${limit}`),
    seed: (count) => request("/api/pings/seed", post({ count })),
    analyzeZone: (params) => request("/api/pings/analyze-zone", post(params)),
};
