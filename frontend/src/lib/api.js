import axios from "axios";

const TOKEN_KEY = "water_intel_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t) {
  localStorage.setItem(TOKEN_KEY, t);
}
export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

const client = axios.create({ baseURL: "", timeout: 60000 });

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const status = err.response?.status;
    const detail = err.response?.data?.detail;
    if (status === 401 && !err.config?.url?.includes("/auth/")) {
      clearToken();
      window.location.href = "/login";
    }
    const msg = typeof detail === "string" ? detail : detail ? JSON.stringify(detail) : err.message;
    return Promise.reject(new Error(msg || `Request failed (${status || "network"})`));
  }
);

export const api = {
  get: (path) => client.get(path),
  post: (path, body) => client.post(path, body),
  del: (path) => client.delete(path),
};
