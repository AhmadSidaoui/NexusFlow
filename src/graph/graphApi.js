const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL || "";

export async function requestJson(url, options) {
  const response = await fetch(`${apiBaseUrl}${url}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Request failed.");
  }

  return data;
}

export function fetchGraph() {
  return requestJson("/api/graph");
}

export function createNode(payload) {
  return requestJson("/api/nodes", {
    method: "POST",
    body: JSON.stringify(payload),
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
