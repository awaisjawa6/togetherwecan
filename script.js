
const phoneInput = document.querySelector("#phone");

const phoneIti = window.intlTelInput(phoneInput, {
    initialCountry: "pk",
    separateDialCode: true,

    // Load phone validation utilities from jsDelivr
    loadUtils: () => import(
        "https://cdn.jsdelivr.net/npm/intl-tel-input@29.5.12/dist/js/utils.js"
    )
});

const SUPABASE_URL = "https://szrlpkqfstwyovayapwk.supabase.co";
const SUPABASE_KEY = "sb_publishable_lMtTolZpdRSQX2oLRfEXzw_j57b4S5F";

const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_KEY
);

const form = document.getElementById("contributionForm");
const message = document.getElementById("formMessage");

const proofInput = document.getElementById("proofImage");
const proofPreview = document.getElementById("proofPreview");
const proofPreviewArea = document.getElementById("proofPreviewArea");
const proofFileName = document.getElementById("proofFileName");
const removeProofButton = document.getElementById("removeProof");

let previewUrl = null;

function clearProofPreview() {
    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        previewUrl = null;
    }

    proofInput.value = "";
    proofPreview.src = "";
    proofPreviewArea.hidden = true;
    proofFileName.textContent = "";
}

proofInput.addEventListener("change", function() {
    const file = proofInput.files[0];

    if (!file) {
        clearProofPreview();
        return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
        alert("Please select a JPG, PNG or WEBP image.");
        clearProofPreview();
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        alert("Image size must not exceed 5 MB.");
        clearProofPreview();
        return;
    }

    if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
    }

    previewUrl = URL.createObjectURL(file);
    proofPreview.src = previewUrl;
    proofFileName.textContent = file.name;
    proofPreviewArea.hidden = false;
});

removeProofButton.addEventListener("click", clearProofPreview);

form.addEventListener("submit", async function(event) {
    event.preventDefault();

    const name = document.getElementById("name").value.trim();
    const amount = Number(document.getElementById("amount").value);
    const method = document.getElementById("method").value;
    const file = proofInput.files[0];

    if (!name || !Number.isFinite(amount) || amount <= 0 || !method || !file) {
        message.textContent =
            "Please enter all details and upload your payment screenshot.";
        return;
    }

    const button = form.querySelector("button[type='submit']");

    button.disabled = true;
    button.textContent = "Uploading...";

    try {
        // Wait for international phone utilities
        await phoneIti.promise;

        if (!phoneIti.isValidNumber()) {
            throw new Error("Please enter a valid WhatsApp mobile number.");
        }

        // Get complete international number, e.g. +923001234567
        const phone = phoneIti.getNumber();

        const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

        if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
            throw new Error("Please upload a JPG, PNG or WEBP image up to 5 MB.");
        }

        const extension = file.type === "image/jpeg"
            ? "jpg"
            : file.type === "image/png"
                ? "png"
                : "webp";

        const filePath = `${crypto.randomUUID()}.${extension}`;

        const { data: uploadData, error: uploadError } = await db.storage
            .from("payment-proofs")
            .upload(filePath, file, {
                cacheControl: "3600",
                upsert: false,
                contentType: file.type
            });

        if (uploadError) throw uploadError;

        const { error: insertError } = await db
            .from("contributions")
            .insert([{
                contributor_name: name,
                amount: amount,
                payment_method: method,
                phone: phone,
                proof_path: uploadData.path,
                status: "Pending"
            }]);

        if (insertError) throw insertError;

        message.textContent =
            "Your contribution has been submitted successfully. Verification is pending.";

        form.reset();
        clearProofPreview();

    } catch (error) {
        console.error(error);
        message.textContent = "Submission failed: " + error.message;

    } finally {
        button.disabled = false;
        button.textContent = "Submit Contribution →";
    }
});

/* =====================================
   PUBLIC TRANSPARENCY - VERIFIED DATA
===================================== */

async function loadPublicTransparency() {
    const tableBody = document.getElementById("publicContributorsBody");
    const totalAmountElement = document.getElementById("publicTotalAmount");
    const contributorCountElement = document.getElementById("publicContributorCount");
    const messageElement = document.getElementById("transparencyMessage");

    if (!tableBody || !totalAmountElement || !contributorCountElement) {
        return;
    }

    tableBody.innerHTML = "";

    const loadingRow = document.createElement("tr");
    const loadingCell = document.createElement("td");
    loadingCell.colSpan = 4;
    loadingCell.className = "table-status";
    loadingCell.textContent = "Loading verified contributions...";
    loadingRow.appendChild(loadingCell);
    tableBody.appendChild(loadingRow);

    try {
        const { data, error } = await db.rpc(
            "get_public_verified_contributions"
        );

        if (error) {
            throw error;
        }

        const contributions = data || [];

        const total = contributions.reduce((sum, item) => {
            return sum + Number(item.amount || 0);
        }, 0);

        totalAmountElement.textContent = "Rs. " +
            total.toLocaleString("en-PK", {
                minimumFractionDigits: 0,
                maximumFractionDigits: 2
            });

        contributorCountElement.textContent =
            contributions.length.toLocaleString("en-PK");

        tableBody.innerHTML = "";

        if (contributions.length === 0) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 4;
            cell.className = "table-status";
            cell.textContent = "No verified contributions yet. Be the first to make a difference.";

            row.appendChild(cell);
            tableBody.appendChild(row);

            if (messageElement) {
                messageElement.textContent =
                    "Verified contribution records will appear here after review.";
            }

            return;
        }

        contributions.forEach((item, index) => {
            const row = document.createElement("tr");

            const numberCell = document.createElement("td");
            numberCell.textContent = index + 1;

            const nameCell = document.createElement("td");
            nameCell.textContent = item.contributor_name || "Contributor";

            const amountCell = document.createElement("td");
            amountCell.textContent = "Rs. " +
                Number(item.amount || 0).toLocaleString("en-PK", {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 2
                });

            const dateCell = document.createElement("td");

            if (item.created_at) {
                const date = new Date(item.created_at);

                dateCell.textContent = isNaN(date.getTime())
                    ? "—"
                    : date.toLocaleDateString("en-PK", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric"
                    });
            } else {
                dateCell.textContent = "—";
            }

            row.appendChild(numberCell);
            row.appendChild(nameCell);
            row.appendChild(amountCell);
            row.appendChild(dateCell);

            tableBody.appendChild(row);
        });

        if (messageElement) {
            messageElement.textContent =
                "Showing " + contributions.length +
                " verified contribution record(s). Only verified records are displayed.";
        }

    } catch (error) {
        console.error("Transparency loading error:", error);

        tableBody.innerHTML = "";

        const row = document.createElement("tr");
        const cell = document.createElement("td");

        cell.colSpan = 4;
        cell.className = "table-status";
        cell.textContent = "Unable to load verified contributions. Please try again later.";

        row.appendChild(cell);
        tableBody.appendChild(row);

        if (messageElement) {
            messageElement.textContent =
                "Transparency data is temporarily unavailable.";
        }
    }
}

// Load public verified contributions when the page opens.
loadPublicTransparency();

// Automatically refresh transparency every 15 seconds.
setInterval(() => {
    loadPublicTransparency();
}, 15000);
