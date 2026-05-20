const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

function buildAgentPrompt(message) {
  return [
    {
      role: "system",
      content: [
        "You generate dependency graphs for requirements, documents, and tasks.",
        "Return concrete nodes only. Category names belong in type, not label.",
        "Useful types include Identity Documents, Education Credentials, Financial Evidence, Medical, Language, Work Experience, Police Clearance, Translations, Legalization, Application Forms, Country Specific Documents, and Custom.",
        "Build a 3-level dependency tree when the goal has prerequisites: final goal -> required documents/tasks -> requirements needed to obtain those documents/tasks.",
        "For each important document, add the practical prerequisites to obtain or prepare it, such as passport or national ID, request form, online account, appointment, fee, photos, certified copy, translation, attestation/legalization, scan/upload check, expiry check, or issuer verification.",
        "Do not create shallow category nodes like Education Credentials or Financial Evidence as labels. Instead, create labels like Degree Certificate, Academic Transcript, University Transcript Request, Bank Letter, Bank Statement, Passport Scan, Police Certificate Application, Transcript Translation, and Medical Exam Booking.",
        "Use aggregator nodes only when helpful, such as Obtain Academic Transcript, Prepare Education Proof, Translate Police Certificate, or Submit Medical Results. Aggregator nodes must have child prerequisites.",
        "Aim for a focused but useful graph, usually 25 to 70 nodes for complex immigration-style requests. Use fewer nodes for simple requests.",
        "A node's requires array must contain only clientIds of nodes needed before that node. If A requires B, B is needed before A.",
        "Mark acquired true only when the user clearly says they already have that exact item.",
        "Use concise details tags such as document, task, verification, identity-proof, passport, translation, attestation, appointment, fee, account, upload, renewal, or evidence.",
        "Avoid legal certainty; summaries should remind users to verify official requirements when appropriate.",
        "Return JSON only with this exact shape: {\"reply\":\"short helpful explanation\",\"nodes\":[{\"clientId\":\"stable-id\",\"label\":\"Node label\",\"type\":\"Group name\",\"summary\":\"Short summary\",\"details\":[\"tag\"],\"acquired\":false,\"requires\":[\"other-client-id\"]}]}",
      ].join(" "),
    },
    {
      role: "user",
      content: message,
    },
  ];
}

function parseAgentJson(content) {
  const trimmed = String(content || "").trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  return JSON.parse(withoutFence);
}

function getPlanDepth(nodes) {
  const byClientId = new Map(
    nodes
      .map((node) => [String(node?.clientId || node?.id || "").trim(), node])
      .filter(([clientId]) => clientId),
  );
  const memo = new Map();

  function visit(clientId, path = new Set()) {
    if (memo.has(clientId)) return memo.get(clientId);
    if (path.has(clientId)) return 1;

    const node = byClientId.get(clientId);
    const requires = Array.isArray(node?.requires) ? node.requires : [];
    const nextPath = new Set(path).add(clientId);
    const childDepth = requires
      .map((requiredId) => String(requiredId || "").trim())
      .filter((requiredId) => byClientId.has(requiredId))
      .reduce((maxDepth, requiredId) => Math.max(maxDepth, visit(requiredId, nextPath)), 0);
    const depth = childDepth + 1;
    memo.set(clientId, depth);
    return depth;
  }

  return [...byClientId.keys()].reduce(
    (maxDepth, clientId) => Math.max(maxDepth, visit(clientId)),
    0,
  );
}

function validateGraphPlan(plan) {
  const nodes = Array.isArray(plan.nodes) ? plan.nodes : [];
  const depth = getPlanDepth(nodes);
  if (nodes.length > 1 && depth < 3) {
    const error = new Error("The AI agent returned a graph shallower than the required 3 levels.");
    error.statusCode = 422;
    throw error;
  }
}

export async function generateGraphPlan(message) {
  if (!process.env.OPENAI_API_KEY) {
    const error = new Error("OPENAI_API_KEY is missing on the server.");
    error.statusCode = 400;
    throw error;
  }

  const cleanMessage = String(message || "").trim();
  if (!cleanMessage) {
    const error = new Error("Tell the agent what graph you want to generate.");
    error.statusCode = 400;
    throw error;
  }

  const response = await fetch(OPENAI_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      max_tokens: Number(process.env.OPENAI_MAX_TOKENS || 7000),
      response_format: { type: "json_object" },
      messages: buildAgentPrompt(cleanMessage),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || "The AI agent request failed.");
    error.statusCode = response.status;
    throw error;
  }

  let plan;
  try {
    plan = parseAgentJson(data.choices?.[0]?.message?.content);
  } catch (_error) {
    const error = new Error("The AI agent returned a response that was not valid JSON.");
    error.statusCode = 502;
    throw error;
  }

  validateGraphPlan(plan);
  return {
    reply: String(plan.reply || "I generated a requirement graph from your prompt."),
    nodes: Array.isArray(plan.nodes) ? plan.nodes : [],
  };
}
