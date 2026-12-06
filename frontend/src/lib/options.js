import axios from "axios";
import { getToken } from "./api";

let cache = null;

export async function getOptions() {
  if (!cache) {
    const res = await axios.get("/api/options", {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    cache = res.data;
  }
  return cache;
}
