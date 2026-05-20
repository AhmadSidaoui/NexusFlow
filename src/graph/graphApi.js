const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL || "";

export async function requestJson(url, options) {
  const response = await fetch(`${apiBaseUrl}${url}`, {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options,
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  return data;
}

export function fetchCurrentUser() {
  return requestJson("/api/me");
}

export function login(email, password) {
  return requestJson("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function register(email, password) {
  return requestJson("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logout() {
  return requestJson("/api/auth/logout", {
    method: "POST",
  });
}

export function fetchGraph() {
  return requestJson("/api/graph");
}

export function clearGraph() {
  return requestJson("/api/graph", {
    method: "DELETE",
  });
}

export function restoreGraphBackup() {
  return requestJson("/api/graph/restore", {
    method: "POST",
  });
}

export function createNode(payload) {
  return requestJson("/api/nodes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function generateGraphWithAgent(message) {
  return requestJson("/api/agent/generate-graph", {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export function updateNode(id, payload) {
  return requestJson(`/api/nodes/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function setNodeAcquired(id, acquired) {
  return requestJson(`/api/nodes/${id}/acquired`, {
    method: "PATCH",
    body: JSON.stringify({ acquired }),
  });
}

export function deleteNode(id) {
  return requestJson(`/api/nodes/${id}`, {
    method: "DELETE",
  });
}
