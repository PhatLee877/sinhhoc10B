const OWNER = "PhatLee877";
const REPO = "sinhhoc10B";
const BRANCH = "main";
const LOG_FILE = "logs.json";
const ALLOWED_ORIGIN = "https://phatlee877.github.io";

const BASE_HEADERS = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...BASE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function decodeGitHubContent(content) {
  const binary = atob(String(content || "").replace(/\s/g, ""));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeGitHubContent(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  // Chunking avoids overflowing the argument limit of String.fromCharCode.
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

function validateRecord(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Dữ liệu gửi lên không hợp lệ.");
  }

  const name = String(body.name ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!name || name.length > 40) {
    throw new Error("Tên phải có từ 1 đến 40 ký tự.");
  }

  const score = String(body.score ?? "").replace(/\s/g, "");
  const scoreMatch = score.match(/^(\d{1,4})\/(\d{1,4})$/);
  if (!scoreMatch) {
    throw new Error("Điểm phải có dạng số_đạt/tổng_điểm.");
  }

  const earned = Number(scoreMatch[1]);
  const maximum = Number(scoreMatch[2]);
  if (maximum < 1 || earned > maximum) {
    throw new Error("Điểm không hợp lệ.");
  }

  const allowedTypes = new Set(["all", "trl ngắn", "đúng sai", "trắc nghiệm"]);
  const type = String(body.type ?? "");
  if (!allowedTypes.has(type)) {
    throw new Error("Loại bài làm không hợp lệ.");
  }

  // Intentionally store only these three fields.
  return { name, score, type };
}

async function githubRequest(url, token, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "Authorization": `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "BioQuiz10-Result-Logger",
      ...(options.headers || {})
    }
  });
}

async function appendLog(record, token) {
  const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${LOG_FILE}`;

  // Retry conflicts so two submissions arriving close together are less likely
  // to overwrite each other.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const readResponse = await githubRequest(
      `${apiUrl}?ref=${encodeURIComponent(BRANCH)}`,
      token
    );

    let records = [];
    let currentSha;

    if (readResponse.status === 404) {
      records = [];
    } else {
      if (!readResponse.ok) {
        throw new Error("Không đọc được logs.json từ GitHub.");
      }
      const fileData = await readResponse.json();
      currentSha = fileData.sha;
      try {
        records = JSON.parse(decodeGitHubContent(fileData.content));
      } catch (_) {
        throw new Error("logs.json hiện tại không phải JSON hợp lệ.");
      }
      if (!Array.isArray(records)) {
        throw new Error("logs.json phải chứa một mảng JSON.");
      }
    }

    records.push(record);
    const content = encodeGitHubContent(`${JSON.stringify(records, null, 2)}\n`);
    const body = {
      message: "Add BioQuiz 10 result",
      content,
      branch: BRANCH
    };
    if (currentSha) body.sha = currentSha;

    const writeResponse = await githubRequest(apiUrl, token, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    if (writeResponse.ok) return;
    if (writeResponse.status === 409 || writeResponse.status === 422) continue;

    throw new Error("GitHub không chấp nhận cập nhật logs.json.");
  }

  throw new Error("Có lượt ghi log khác cùng lúc. Hãy thử nộp lại sau.");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");

    if (origin !== ALLOWED_ORIGIN) {
      return jsonResponse({ ok: false, error: "Nguồn truy cập không được phép." }, 403);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: BASE_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/log" || request.method !== "POST") {
      return jsonResponse({ ok: false, error: "Không tìm thấy đường dẫn." }, 404);
    }

    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return jsonResponse({ ok: false, error: "Yêu cầu phải dùng JSON." }, 415);
    }

    if (!env.GITHUB_TOKEN) {
      return jsonResponse({ ok: false, error: "Worker chưa được cấu hình GITHUB_TOKEN." }, 500);
    }

    try {
      const rawBody = await request.text();
      if (rawBody.length > 3000) {
        return jsonResponse({ ok: false, error: "Dữ liệu gửi lên quá lớn." }, 413);
      }

      const record = validateRecord(JSON.parse(rawBody));
      await appendLog(record, env.GITHUB_TOKEN);
      return jsonResponse({ ok: true });
    } catch (error) {
      const message = error instanceof SyntaxError
        ? "JSON gửi lên không hợp lệ."
        : (error && error.message ? error.message : "Không thể ghi log.");
      return jsonResponse({ ok: false, error: message }, 400);
    }
  }
};
