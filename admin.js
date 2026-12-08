
const SUPABASE_URL = "https://szrlpkqfstwyovayapwk.supabase.co";
const SUPABASE_KEY = "sb_publishable_lMtTolZpdRSQX2oLRfEXzw_j57b4S5F";

const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

const loginSection = document.getElementById("loginSection");
const dashboardSection = document.getElementById("dashboardSection");
const loginForm = document.getElementById("loginForm");
const loginMessage = document.getElementById("loginMessage");
const dashboardMessage = document.getElementById("dashboardMessage");
const recordsBody = document.getElementById("recordsBody");
const emptyMessage = document.getElementById("emptyMessage");

// Your WhatsApp Business account number (sender)
const SENDER_WHATSAPP = "923254592507";

function showMessage(element, message, isError = false) {
    element.textContent = message;
    element.style.color = isError ? "#b42318" : "#18794e";
}

function showLogin() {
    loginSection.hidden = false;
    dashboardSection.hidden = true;
}

function showDashboard() {
    loginSection.hidden = true;
    dashboardSection.hidden = false;
}

async function checkAdminAccess() {
    const { data: { session }, error } = await db.auth.getSession();

    if (error || !session) {
        showLogin();
        return;
    }

    const { data, error: adminError } = await db
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", session.user.id)
        .maybeSingle();

    if (adminError || !data) {
        await db.auth.signOut();
        showLogin();
        showMessage(
            loginMessage,
            "This account does not have admin permission.",
            true
        );
        return;
    }

    showDashboard();
    await loadContributions();
}

loginForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const email = document.getElementById("adminEmail").value.trim();
    const password = document.getElementById("adminPassword").value;
    const loginBtn = document.getElementById("loginBtn");

    loginBtn.disabled = true;
    loginBtn.textContent = "Logging in...";
    showMessage(loginMessage, "");

    try {
        const { data, error } = await db.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        const { data: admin, error: adminError } = await db
            .from("platform_admins")
            .select("user_id")
            .eq("user_id", data.user.id)
            .maybeSingle();

        if (adminError) throw adminError;

        if (!admin) {
            throw new Error("This account does not have admin permission.");
        }

        showDashboard();
        await loadContributions();

    } catch (error) {
        console.error(error);
        showMessage(loginMessage, error.message || "Login failed.", true);
    } finally {
        loginBtn.disabled = false;
        loginBtn.textContent = "Login";
    }
});

async function viewProof(path) {
    showMessage(dashboardMessage, "Opening payment screenshot...");

    const { data, error } = await db.storage
        .from("payment-proofs")
        .createSignedUrl(path, 60);

    if (error) {
        console.error(error);
        showMessage(
            dashboardMessage,
            "Could not open screenshot: " + error.message,
            true
        );
        return;
    }

    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
    showMessage(dashboardMessage, "Payment screenshot opened.");
}

// Open WhatsApp with a personalized thank-you message
function sendThankYou(item) {
    if (item.status !== "Verified") {
        showMessage(
            dashboardMessage,
            "Please verify this contribution first.",
            true
        );
        return;
    }

    if (!item.phone) {
        showMessage(
            dashboardMessage,
            "This contributor has no WhatsApp number saved.",
            true
        );
        return;
    }

    // WhatsApp recipient number must contain digits only
    const recipient = String(item.phone).replace(/\D/g, "");

    if (!recipient || recipient.length < 7) {
        showMessage(
            dashboardMessage,
            "The contributor's WhatsApp number is invalid.",
            true
        );
        return;
    }

    const name = item.contributor_name || "Friend";
    const amount = Number(item.amount).toLocaleString("en-PK");

    const message =
`TogetherWeCan ❤️

Dear ${name},

Your contribution of Rs. ${amount} has been successfully verified.

Thank you for becoming a part of TogetherWeCan. Your kindness helps us spread hope and make a positive difference.

One Heart. One Kindness. Countless Hopes.

With gratitude,
Team TogetherWeCan`;

    const whatsappUrl =
        "https://wa.me/" + recipient + "?text=" +
        encodeURIComponent(message);

    window.open(whatsappUrl, "_blank", "noopener,noreferrer");
}

async function loadContributions() {
    recordsBody.innerHTML = "";
    emptyMessage.hidden = true;

    showMessage(dashboardMessage, "Loading contributions...");

    const { data, error } = await db
        .from("contributions")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        console.error(error);
        showMessage(
            dashboardMessage,
            "Could not load contributions: " + error.message,
            true
        );
        return;
    }

    const records = data || [];

    const verified = records.filter(item => item.status === "Verified");
    const pending = records.filter(item => item.status === "Pending");

    const totalVerified = verified.reduce(
        (sum, item) => sum + Number(item.amount), 0
    );

    document.getElementById("verifiedAmount").textContent =
        "Rs. " + totalVerified.toLocaleString("en-PK");

    document.getElementById("contributorsCount").textContent =
        verified.length;

    document.getElementById("pendingCount").textContent =
        pending.length;

    if (records.length === 0) {
        emptyMessage.hidden = false;
    }

    records.forEach(item => {
        const tr = document.createElement("tr");

        const values = [
            new Date(item.created_at).toLocaleString(),
            item.contributor_name,
            item.phone || "Not provided",
            "Rs. " + Number(item.amount).toLocaleString("en-PK"),
            item.payment_method,
            item.status
        ];

        values.forEach(value => {
            const td = document.createElement("td");
            td.textContent = value ?? "";
            tr.appendChild(td);
        });

        // Payment Proof column
        const proofCell = document.createElement("td");

        if (item.proof_path) {
            const proofBtn = document.createElement("button");
            proofBtn.type = "button";
            proofBtn.textContent = "View Proof";

            proofBtn.addEventListener("click", () => {
                viewProof(item.proof_path);
            });

            proofCell.appendChild(proofBtn);
        } else {
            proofCell.textContent = "No proof";
        }

        tr.appendChild(proofCell);

        // Actions column
        const actions = document.createElement("td");

        if (item.status === "Pending") {
            const verifyBtn = document.createElement("button");
            verifyBtn.type = "button";
            verifyBtn.textContent = "Verify";

            verifyBtn.addEventListener("click", () => {
                updateStatus(item.id, "Verified");
            });

            const rejectBtn = document.createElement("button");
            rejectBtn.type = "button";
            rejectBtn.textContent = "Reject";

            rejectBtn.addEventListener("click", () => {
                updateStatus(item.id, "Rejected");
            });

            actions.append(verifyBtn, rejectBtn);

        } else if (item.status === "Verified") {
            const thankYouBtn = document.createElement("button");
            thankYouBtn.type = "button";
            thankYouBtn.textContent = "Send Thank You";

            thankYouBtn.addEventListener("click", () => {
                sendThankYou(item);
            });

            actions.appendChild(thankYouBtn);

        } else {
            actions.textContent = "No action";
        }

        tr.appendChild(actions);
        recordsBody.appendChild(tr);
    });

    showMessage(dashboardMessage, "Contributions loaded successfully.");
}

async function updateStatus(id, newStatus) {
    const confirmed = window.confirm(
        "Are you sure you want to mark this contribution as " +
        newStatus + "?"
    );

    if (!confirmed) return;

    const { error } = await db
        .from("contributions")
        .update({ status: newStatus })
        .eq("id", id);

    if (error) {
        console.error(error);
        showMessage(
            dashboardMessage,
            "Status update failed: " + error.message,
            true
        );
        return;
    }

    await loadContributions();
}

document.getElementById("refreshBtn")
    .addEventListener("click", loadContributions);

document.getElementById("logoutBtn")
    .addEventListener("click", async function() {
        const { error } = await db.auth.signOut();

        if (error) {
            showMessage(dashboardMessage, error.message, true);
            return;
        }

        loginForm.reset();
        showLogin();
    });

checkAdminAccess();
