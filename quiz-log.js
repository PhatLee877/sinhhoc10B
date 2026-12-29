/* BIOQUIZ 10 — required student name + GitHub result logging
 * Add this file to the repository root and include:
 * <script src="./quiz-log.js"></script>
 * immediately before </body> in index.html.
 */
(() => {
  "use strict";

  // Replace this with your deployed Cloudflare Worker URL.
  const LOG_API_URL = "https://YOUR-WORKER-NAME.YOUR-SUBDOMAIN.workers.dev/api/log";
  const NAME_KEY = "bioquiz10_student_name";

  let activeName = "";
  let pendingAction = null;
  let loggedThisAttempt = false;

  const $ = (id) => document.getElementById(id);

  try {
    activeName = sessionStorage.getItem(NAME_KEY) || "";
  } catch (_) {
    activeName = "";
  }

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function injectStyles() {
    const style = make("style");
    style.textContent = `
      #bioNameBar {
        display:flex; align-items:center; justify-content:space-between;
        gap:12px; flex-wrap:wrap; margin:14px 0 0; padding:11px 13px;
        border:1px solid #394968; border-radius:12px;
        background:#101d30; color:#dce7f8; font-size:12px;
      }
      #bioNameBar strong { color:#bcb0ff; overflow-wrap:anywhere; }
      #bioNameChange {
        border:1px solid #526486; border-radius:9px; background:#1b2a43;
        color:#edf4ff; padding:7px 10px; font:inherit; font-weight:750;
      }
      #bioNameModal {
        position:fixed; inset:0; z-index:99999; display:none;
        align-items:center; justify-content:center; padding:16px;
        background:rgba(3,8,18,.86);
      }
      #bioNameModal.open { display:flex; }
      #bioNameModal .bio-name-box {
        width:min(440px,100%); padding:21px; border-radius:17px;
        border:1px solid #52618a; background:#121e31; color:#edf4ff;
        box-shadow:0 24px 70px #0008;
      }
      #bioNameModal h2 { margin:0 0 7px; font-size:19px; }
      #bioNameModal p { color:#aebdd3; font-size:12px; margin:0 0 15px; }
      #bioNameInput {
        width:100%; min-height:46px; border:1px solid #526486;
        border-radius:10px; background:#091629; color:#edf4ff;
        padding:10px 12px; font:inherit; outline:none;
      }
      #bioNameInput:focus { border-color:#a392ff; box-shadow:0 0 0 3px #9b8cff22; }
      #bioNameError { min-height:18px; margin:7px 0 10px; color:#ff9eaa; font-size:11px; }
      .bio-name-actions { display:flex; gap:8px; justify-content:flex-end; flex-wrap:wrap; }
      .bio-name-actions button {
        border:1px solid #526486; border-radius:9px; padding:9px 13px;
        color:#edf4ff; background:#1b2a43; font:inherit; font-size:12px; font-weight:750;
      }
      .bio-name-actions .primary {
        border:0; background:linear-gradient(115deg,#8b7cff,#6c6de8);
      }
      #bioLogStatus {
        margin-top:12px; border:1px solid #334966; border-radius:11px;
        padding:10px 12px; background:#0d1a2d; color:#c9d8ec; font-size:12px;
      }
      #bioLogStatus[data-state="success"] { border-color:#327d6d; color:#bceedd; }
      #bioLogStatus[data-state="error"] { border-color:#85505a; color:#ffc2ca; }
    `;
    document.head.appendChild(style);
  }

  function buildNameUI() {
    const setup = $("setupView");
    if (setup && ! $("bioNameBar")) {
      const bar = make("div");
      bar.id = "bioNameBar";

      const text = make("div");
      text.id = "bioNameText";
      bar.appendChild(text);

      const change = make("button", "", "Đổi tên");
      change.id = "bioNameChange";
      change.type = "button";
      change.addEventListener("click", () => {
        pendingAction = null;
        openNameModal(true);
      });
      bar.appendChild(change);

      const hero = setup.querySelector(".hero");
      if (hero && hero.parentNode) hero.parentNode.insertBefore(bar, hero.nextSibling);
      else setup.prepend(bar);
    }

    if (!$("bioNameModal")) {
      const modal = make("div");
      modal.id = "bioNameModal";
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      modal.setAttribute("aria-labelledby", "bioNameTitle");

      const box = make("div", "bio-name-box");
      const title = make("h2", "", "Nhập tên trước khi làm bài");
      title.id = "bioNameTitle";
      const description = make(
        "p",
        "",
        "Tên này sẽ được lưu cùng điểm và loại bài làm. Bạn có thể dùng tên hiển thị hoặc biệt danh; không nhập số điện thoại hay thông tin riêng tư."
      );
      const input = make("input");
      input.id = "bioNameInput";
      input.type = "text";
      input.maxLength = 40;
      input.autocomplete = "nickname";
      input.placeholder = "Nhập tên hiển thị (tối đa 40 ký tự)";
      input.setAttribute("aria-label", "Tên hiển thị");
      const error = make("div");
      error.id = "bioNameError";
      error.setAttribute("aria-live", "polite");

      const actions = make("div", "bio-name-actions");
      const cancel = make("button", "", "Để sau");
      cancel.type = "button";
      cancel.id = "bioNameCancel";
      cancel.addEventListener("click", closeNameModal);
      const save = make("button", "primary", "Xác nhận");
      save.type = "button";
      save.id = "bioNameSave";
      save.addEventListener("click", saveNameAndContinue);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") saveNameAndContinue();
        if (event.key === "Escape") closeNameModal();
      });

      actions.append(cancel, save);
      box.append(title, description, input, error, actions);
      modal.appendChild(box);
      modal.addEventListener("click", (event) => {
        if (event.target === modal) closeNameModal();
      });
      document.body.appendChild(modal);
    }

    if (!$("bioLogStatus")) {
      const resultView = $("resultView");
      const resultHero = resultView && resultView.querySelector(".resulthero");
      if (resultHero) {
        const status = make("div");
        status.id = "bioLogStatus";
        status.setAttribute("aria-live", "polite");
        status.hidden = true;
        resultHero.insertAdjacentElement("afterend", status);
      }
    }

    updateNameBar();
  }

  function updateNameBar() {
    const label = $("bioNameText");
    if (!label) return;
    if (activeName) {
      label.textContent = "Tên đang dùng: ";
      const strong = make("strong", "", activeName);
      label.appendChild(strong);
    } else {
      label.textContent = "Bạn cần nhập tên trước khi bắt đầu hoặc tiếp tục làm bài.";
    }
  }

  function openNameModal(isChanging) {
    const modal = $("bioNameModal");
    const input = $("bioNameInput");
    const cancel = $("bioNameCancel");
    const error = $("bioNameError");
    if (!modal || !input) return;

    input.value = isChanging ? activeName : "";
    error.textContent = "";
    cancel.hidden = false;
    modal.classList.add("open");
    window.setTimeout(() => input.focus(), 0);
  }

  function closeNameModal() {
    const modal = $("bioNameModal");
    if (modal) modal.classList.remove("open");
    pendingAction = null;
  }

  function saveNameAndContinue() {
    const input = $("bioNameInput");
    const error = $("bioNameError");
    if (!input || !error) return;

    const name = input.value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();
    if (!name) {
      error.textContent = "Bạn cần nhập tên trước khi làm bài.";
      input.focus();
      return;
    }
    if (name.length > 40) {
      error.textContent = "Tên tối đa 40 ký tự.";
      input.focus();
      return;
    }

    activeName = name;
    try {
      sessionStorage.setItem(NAME_KEY, name);
    } catch (_) {
      // activeName remains available for the current page session.
    }

    const action = pendingAction;
    pendingAction = null;
    const modal = $("bioNameModal");
    if (modal) modal.classList.remove("open");
    updateNameBar();

    if (action) {
      loggedThisAttempt = false;
      action.click();
    }
  }

  function requireNameBeforeStart(event) {
    const action = event.target && event.target.closest
      ? event.target.closest("#startBtn, #resumeBtn")
      : null;
    if (!action) return;

    if (activeName) {
      loggedThisAttempt = false;
      return;
    }

    event.preventDefault();
    event.stopImmediatePropagation();
    pendingAction = action;
    openNameModal(false);
  }

  const TYPE_LABELS = {
    all: "all",
    short: "trl ngắn",
    tf: "đúng sai",
    mcq: "trắc nghiệm"
  };

  function showLogStatus(message, state) {
    const status = $("bioLogStatus");
    if (!status) return;
    status.hidden = false;
    status.dataset.state = state || "info";
    status.textContent = message;
  }

  async function sendLog(payload) {
    if (LOG_API_URL.includes("YOUR-WORKER-NAME")) {
      showLogStatus(
        "Chưa cấu hình API ghi log. Hãy thay LOG_API_URL trong quiz-log.js bằng địa chỉ Worker đã triển khai.",
        "error"
      );
      return;
    }

    showLogStatus("Đang lưu kết quả lên GitHub…", "info");

    try {
      const response = await fetch(LOG_API_URL, {
        method: "POST",
        mode: "cors",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      let data = {};
      try { data = await response.json(); } catch (_) {}

      if (!response.ok || data.ok !== true) {
        throw new Error(data.error || `Máy chủ trả về mã ${response.status}`);
      }

      showLogStatus("Đã lưu log gồm tên, điểm và loại bài làm vào logs.json.", "success");
    } catch (error) {
      showLogStatus(
        `Không lưu được log: ${error && error.message ? error.message : "lỗi kết nối"}. Kết quả làm bài trên trang vẫn được giữ.`,
        "error"
      );
    }
  }

  function captureSubmit(event) {
    const button = event.target && event.target.closest
      ? event.target.closest("#submitBtn, #submitSideBtn")
      : null;
    if (!button || loggedThisAttempt) return;

    // The button says "Quay lại kết quả" in review mode, so do not log again.
    const buttonLabel = (button.textContent || "").trim().toLocaleLowerCase("vi");
    if (!buttonLabel.includes("nộp bài")) return;

    window.setTimeout(() => {
      const resultView = $("resultView");
      if (!resultView || resultView.classList.contains("hidden")) return;

      const scoreElement = $("scoreText");
      const scoreText = scoreElement ? scoreElement.textContent : "";
      const match = String(scoreText).match(/(\d+)\s*\/\s*(\d+)/);
      if (!match) {
        showLogStatus("Không đọc được điểm để ghi log. Hãy tải lại trang và thử lại.", "error");
        return;
      }

      const typeSelect = $("typeSelect");
      const typeValue = typeSelect ? typeSelect.value : "all";
      const payload = {
        name: activeName || "Chưa nhập tên",
        score: `${Number(match[1])}/${Number(match[2])}`,
        type: TYPE_LABELS[typeValue] || "all"
      };

      loggedThisAttempt = true;
      sendLog(payload);
    }, 350);
  }

  function init() {
    injectStyles();
    buildNameUI();
    document.addEventListener("click", requireNameBeforeStart, true);
    document.addEventListener("click", captureSubmit, true);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
