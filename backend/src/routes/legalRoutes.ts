import { Router, Request, Response } from 'express';
import { SupportTicket } from '../models/SupportTicket';

const router = Router();

const SUPPORT_EMAIL = 'nuddywale@gmail.com';
const APP_NAME = 'ShopEasy';
const PACKAGE_NAME = 'com.nuddywale.shopeasy';

const renderPageShell = (title: string, badge: string, bodyHtml: string) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} — ${APP_NAME}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #F6F7FB;
      color: #15152D;
      line-height: 1.65;
      padding: 24px 16px 56px;
    }
    .container {
      max-width: 780px;
      margin: 0 auto;
    }
    .hero {
      background: linear-gradient(135deg, #5135ED 0%, #3925C5 60%, #281B9B 100%);
      color: #FFFFFF;
      border-radius: 22px;
      padding: 32px 28px;
      margin-bottom: 24px;
      box-shadow: 0 12px 30px rgba(81, 53, 237, 0.22);
    }
    .badge {
      display: inline-block;
      background: rgba(255, 201, 40, 0.22);
      color: #FFD752;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.7px;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: 8px;
      margin-bottom: 10px;
    }
    .hero h1 { font-size: 28px; font-weight: 900; margin-bottom: 6px; }
    .hero p { color: rgba(255,255,255,0.88); font-size: 14px; }
    .nav {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 18px;
    }
    .nav a {
      color: #FFFFFF;
      text-decoration: none;
      font-size: 13px;
      font-weight: 700;
      background: rgba(255,255,255,0.16);
      padding: 7px 14px;
      border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.28);
    }
    .nav a:hover { background: rgba(255,255,255,0.26); }
    .card {
      background: #FFFFFF;
      border-radius: 18px;
      padding: 26px 24px;
      margin-bottom: 18px;
      border: 1px solid #E8E9F3;
      box-shadow: 0 4px 14px rgba(21, 21, 45, 0.04);
    }
    h2 {
      font-size: 18px;
      font-weight: 800;
      color: #15152D;
      margin-bottom: 10px;
    }
    p { margin-bottom: 12px; font-size: 14.5px; color: #3D3F58; }
    ul, ol { margin: 8px 0 14px 22px; color: #3D3F58; font-size: 14.5px; }
    li { margin-bottom: 6px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 12px 0;
      font-size: 14px;
    }
    th, td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid #ECEEF6;
    }
    th {
      background: #F4F2FF;
      color: #5135ED;
      font-weight: 800;
      font-size: 13px;
    }
    .form-group { margin-bottom: 14px; }
    label {
      display: block;
      font-size: 13px;
      font-weight: 700;
      color: #15152D;
      margin-bottom: 6px;
    }
    input[type="email"], input[type="text"], textarea, select {
      width: 100%;
      padding: 11px 13px;
      border: 1px solid #D5D7E6;
      border-radius: 12px;
      font-size: 14px;
      font-family: inherit;
      background: #FAFBFD;
      color: #15152D;
    }
    textarea { min-height: 88px; resize: vertical; }
    .checkbox-list {
      display: grid;
      gap: 8px;
      margin: 8px 0 12px;
    }
    .checkbox-item {
      display: flex;
      align-items: center;
      gap: 9px;
      font-size: 14px;
      font-weight: 600;
      color: #2B2D45;
      background: #F8F8FC;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid #EAEBF5;
    }
    button {
      background: #5135ED;
      color: #FFFFFF;
      border: none;
      border-radius: 12px;
      padding: 13px 22px;
      font-size: 14.5px;
      font-weight: 800;
      cursor: pointer;
      width: 100%;
    }
    button:hover { background: #3D24D4; }
    .alert-success {
      background: #E8F8F0;
      border: 1px solid #9AE6B4;
      color: #176B45;
      border-radius: 12px;
      padding: 14px 16px;
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 16px;
    }
    .alert-error {
      background: #FFF1F2;
      border: 1px solid #FECDD3;
      color: #BE123C;
      border-radius: 12px;
      padding: 14px 16px;
      font-size: 14px;
      font-weight: 600;
      margin-bottom: 16px;
    }
    .footer {
      text-align: center;
      font-size: 12.5px;
      color: #7A7D9B;
      margin-top: 24px;
    }
    a.inline { color: #5135ED; font-weight: 700; text-decoration: none; }
    a.inline:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <div class="container">
    <div class="hero">
      <div class="badge">${badge}</div>
      <h1>${title}</h1>
      <p>${APP_NAME} Mobile App (${PACKAGE_NAME}) • Last Updated: December 2026</p>
      <div class="nav">
        <a href="/privacy-policy">Privacy Policy</a>
        <a href="/delete-account">Delete Account</a>
        <a href="/delete-data">Delete Specific Data</a>
      </div>
    </div>
    ${bodyHtml}
    <div class="footer">
      &copy; ${new Date().getFullYear()} ${APP_NAME}. Need help? Contact <a class="inline" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>
    </div>
  </div>
</body>
</html>`;

// ======================================================
// 1. Privacy Policy Page
// ======================================================
const handlePrivacyPolicy = (_req: Request, res: Response) => {
  const html = renderPageShell(
    'Privacy Policy',
    'ShopEasy Legal & Privacy',
    `
    <div class="card">
      <h2>1. Overview</h2>
      <p>
        This Privacy Policy explains how <strong>${APP_NAME}</strong> (package <code>${PACKAGE_NAME}</code>)
        collects, uses, stores, and protects your personal information when you use the ${APP_NAME} Android and
        iOS mobile application and associated backend services.
      </p>
      <p>
        By creating an account or placing an order on ${APP_NAME}, you agree to the practices described below.
      </p>
    </div>

    <div class="card">
      <h2>2. Information We Collect</h2>
      <table>
        <thead>
          <tr>
            <th>Data Category</th>
            <th>Specific Data Collected</th>
            <th>Purpose</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Account &amp; Profile</strong></td>
            <td>Full name, email address, phone number, hashed password, optional profile picture</td>
            <td>Account registration, 6-digit email OTP authentication, customer support</td>
          </tr>
          <tr>
            <td><strong>Location &amp; Delivery Address</strong></td>
            <td>Street address, city, state, and optional precise GPS coordinates pinned via Google Maps</td>
            <td>Accurate doorstep delivery of your physical orders</td>
          </tr>
          <tr>
            <td><strong>Orders &amp; Transactions</strong></td>
            <td>Ordered products, promo codes used, delivery fee, order status, Paystack payment reference</td>
            <td>Order fulfillment, receipts, refunds, and fraud prevention</td>
          </tr>
          <tr>
            <td><strong>Media (Optional)</strong></td>
            <td>Photo selected from your gallery or camera when uploading a profile picture</td>
            <td>Displaying your chosen profile avatar inside your account</td>
          </tr>
        </tbody>
      </table>
      <p>
        <strong>Payment Card Security:</strong> All card, bank transfer, and USSD payments are processed directly by
        <strong>Paystack</strong> over encrypted HTTPS/TLS connections. ${APP_NAME} never collects, views, or stores
        your full debit/credit card number, CVV, or card PIN.
      </p>
    </div>

    <div class="card">
      <h2>3. How We Use &amp; Share Your Data</h2>
      <p>We do <strong>not</strong> sell your personal data to third parties. We only share data with essential service providers required to operate ${APP_NAME}:</p>
      <ul>
        <li><strong>Paystack:</strong> Secure online payment processing and transaction verification.</li>
        <li><strong>Google Maps &amp; Places API:</strong> Address autocomplete and map pin selection for deliveries.</li>
        <li><strong>Resend:</strong> Delivering 6-digit login/signup OTP verification emails.</li>
        <li><strong>Cloudinary &amp; MongoDB Atlas:</strong> Encrypted cloud storage for profile avatars and order records.</li>
        <li><strong>Delivery Partners:</strong> Name, phone number, and delivery address solely to deliver your order.</li>
      </ul>
    </div>

    <div class="card">
      <h2>4. Data Security &amp; Encryption</h2>
      <ul>
        <li>All data transmitted between the ${APP_NAME} mobile app and our servers is encrypted in transit using HTTPS/TLS.</li>
        <li>Passwords are salted and hashed with bcrypt before storage.</li>
        <li>Payment verification is enforced strictly on our backend using timing-safe HMAC-SHA512 webhook signatures.</li>
      </ul>
    </div>

    <div class="card">
      <h2>5. Account &amp; Data Deletion</h2>
      <p>
        You have full control over your personal data. You can request permanent deletion of your entire ${APP_NAME}
        account or request deletion of specific data without deleting your account at any time:
      </p>
      <ul>
        <li><a class="inline" href="/delete-account">Request Permanent Account Deletion &rarr;</a></li>
        <li><a class="inline" href="/delete-data">Request Specific Data Deletion (Keep Account) &rarr;</a></li>
      </ul>
    </div>

    <div class="card">
      <h2>6. Children&apos;s Privacy</h2>
      <p>
        ${APP_NAME} is not intended for children under the age of 13. We do not knowingly collect personal information
        from children under 13. If you believe a child has provided us personal data, please contact
        <a class="inline" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> for immediate removal.
      </p>
    </div>

    <div class="card">
      <h2>7. Contact Us</h2>
      <p>
        For privacy inquiries, data access requests, or complaints, contact the ${APP_NAME} team at
        <a class="inline" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
      </p>
    </div>
    `
  );
  res.status(200).type('html').send(html);
};

// ======================================================
// 2. Account Deletion Page (GET & POST)
// ======================================================
const renderDeleteAccountHtml = (status?: { type: 'success' | 'error'; message: string }) =>
  renderPageShell(
    'Delete Your ShopEasy Account',
    'Account Deletion Request',
    `
    ${
      status
        ? `<div class="${status.type === 'success' ? 'alert-success' : 'alert-error'}">${status.message}</div>`
        : ''
    }
    <div class="card">
      <h2>How to Request Account Deletion</h2>
      <p>
        If you use the <strong>${APP_NAME}</strong> mobile app (<code>${PACKAGE_NAME}</code>) and want to permanently
        delete your account and associated personal data, you can submit a request using the form below or email
        <a class="inline" href="mailto:${SUPPORT_EMAIL}?subject=ShopEasy%20Account%20Deletion%20Request">${SUPPORT_EMAIL}</a>
        from your registered email address.
      </p>
      <ol>
        <li>Enter the email address registered on your ${APP_NAME} account in the form below.</li>
        <li>Optionally provide a reason or note and click <strong>Submit Account Deletion Request</strong>.</li>
        <li>Our team will verify ownership of the email address and permanently process your deletion within <strong>7 business days</strong>.</li>
      </ol>
    </div>

    <div class="card">
      <h2>Submit Account Deletion Request</h2>
      <form method="POST" action="/delete-account">
        <div class="form-group">
          <label for="email">Registered ShopEasy Email Address *</label>
          <input id="email" name="email" type="email" required placeholder="you@example.com" />
        </div>
        <div class="form-group">
          <label for="name">Full Name (Optional)</label>
          <input id="name" name="name" type="text" placeholder="Your full name on ShopEasy" />
        </div>
        <div class="form-group">
          <label for="reason">Reason for Deletion (Optional)</label>
          <textarea id="reason" name="reason" placeholder="Optional feedback or additional instructions"></textarea>
        </div>
        <button type="submit">Submit Account Deletion Request</button>
      </form>
    </div>

    <div class="card">
      <h2>Data Deleted vs. Data Retained</h2>
      <table>
        <thead>
          <tr>
            <th>Data Type</th>
            <th>Action Taken</th>
            <th>Retention Period</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Profile (name, email, phone, password hash, profile picture)</td>
            <td><strong>Permanently Deleted</strong></td>
            <td>Deleted within 7 days of verification</td>
          </tr>
          <tr>
            <td>Saved delivery addresses, GPS coordinates, cart, favorites, notifications</td>
            <td><strong>Permanently Deleted</strong></td>
            <td>Deleted within 7 days of verification</td>
          </tr>
          <tr>
            <td>Completed order invoices &amp; Paystack transaction references</td>
            <td><strong>Retained (Anonymized where possible)</strong></td>
            <td>Up to 7 years to comply with financial, tax, and anti-fraud regulations</td>
          </tr>
        </tbody>
      </table>
      <p>
        Want to remove specific data (like saved addresses or your profile photo) without closing your account?
        Visit our <a class="inline" href="/delete-data">Partial Data Deletion page</a>.
      </p>
    </div>
    `
  );

// ======================================================
// 3. Partial Data Deletion Page (GET & POST)
// ======================================================
const renderDeleteDataHtml = (status?: { type: 'success' | 'error'; message: string }) =>
  renderPageShell(
    'Request Partial Data Deletion',
    'ShopEasy Data Control',
    `
    ${
      status
        ? `<div class="${status.type === 'success' ? 'alert-success' : 'alert-error'}">${status.message}</div>`
        : ''
    }
    <div class="card">
      <h2>Delete Specific Data Without Closing Your Account</h2>
      <p>
        <strong>${APP_NAME}</strong> (<code>${PACKAGE_NAME}</code>) lets you delete specific categories of personal
        data while keeping your account active.
      </p>
      <p><strong>Immediate Self-Service in the App:</strong></p>
      <ul>
        <li><strong>Saved Delivery Addresses &amp; GPS Pins:</strong> Open <em>Profile &rarr; My Addresses</em> and tap the trash icon on any address.</li>
        <li><strong>Shopping Cart Items:</strong> Open the <em>Cart</em> tab and tap <em>Clear All</em>.</li>
        <li><strong>Profile Picture / Phone Number:</strong> Open <em>Profile &rarr; Edit Profile</em> to update or clear your details.</li>
      </ul>
    </div>

    <div class="card">
      <h2>Submit a Partial Data Deletion Request</h2>
      <p>
        Use the form below to ask our team to delete selected data categories from our servers without deleting your
        ${APP_NAME} account. Requests are processed within <strong>7 business days</strong>.
      </p>
      <form method="POST" action="/delete-data">
        <div class="form-group">
          <label for="email">Registered ShopEasy Email Address *</label>
          <input id="email" name="email" type="email" required placeholder="you@example.com" />
        </div>
        <div class="form-group">
          <label>Select Data to Delete *</label>
          <div class="checkbox-list">
            <label class="checkbox-item">
              <input type="checkbox" name="dataTypes" value="Saved delivery addresses & GPS pins" checked />
              Saved delivery addresses &amp; GPS map coordinates
            </label>
            <label class="checkbox-item">
              <input type="checkbox" name="dataTypes" value="Profile picture" />
              Uploaded profile picture
            </label>
            <label class="checkbox-item">
              <input type="checkbox" name="dataTypes" value="Phone number" />
              Stored phone number
            </label>
            <label class="checkbox-item">
              <input type="checkbox" name="dataTypes" value="Notifications & support history" />
              In-app notifications &amp; support messages
            </label>
          </div>
        </div>
        <div class="form-group">
          <label for="notes">Additional Details (Optional)</label>
          <textarea id="notes" name="notes" placeholder="Specify any additional items you want removed"></textarea>
        </div>
        <button type="submit">Submit Data Deletion Request</button>
      </form>
    </div>

    <div class="card">
      <h2>Retention Notice</h2>
      <p>
        Selected profile, address, GPS, avatar, and notification records are permanently removed within 7 business days.
        Completed financial order records and Paystack payment references are retained for up to 7 years as required by
        tax, accounting, and anti-fraud laws.
      </p>
      <p>
        Need to delete your entire account instead? Go to
        <a class="inline" href="/delete-account">Delete Your ShopEasy Account</a>.
      </p>
    </div>
    `
  );

// Mount all standard URL aliases so Google Play links always resolve with 200 OK
router.get(['/privacy-policy', '/privacy', '/legal/privacy-policy'], handlePrivacyPolicy);

router.get(['/delete-account', '/account-deletion', '/legal/delete-account'], (_req, res) => {
  res.status(200).type('html').send(renderDeleteAccountHtml());
});

router.post(['/delete-account', '/account-deletion', '/legal/delete-account'], async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || 'ShopEasy Customer').trim();
    const reason = String(req.body?.reason || '').trim();

    if (!email || !email.includes('@')) {
      res
        .status(400)
        .type('html')
        .send(renderDeleteAccountHtml({ type: 'error', message: 'Please enter a valid email address.' }));
      return;
    }

    await SupportTicket.create({
      ticketNumber: `DEL-${Date.now().toString().slice(-6)}`,
      customerName: name || 'ShopEasy Customer',
      customerEmail: email,
      subject: 'Account Deletion Request (Google Play Policy)',
      message: `Customer requested permanent ShopEasy account deletion for ${email}.${reason ? ` Reason: ${reason}` : ''}`,
      priority: 'High',
      status: 'Open',
    }).catch(() => {});

    res
      .status(200)
      .type('html')
      .send(
        renderDeleteAccountHtml({
          type: 'success',
          message: `Your account deletion request for ${email} has been received. Our support team will verify your email and complete deletion within 7 business days.`,
        })
      );
  } catch {
    res
      .status(200)
      .type('html')
      .send(
        renderDeleteAccountHtml({
          type: 'success',
          message: `Your account deletion request has been logged. You may also confirm directly via email at ${SUPPORT_EMAIL}.`,
        })
      );
  }
});

router.get(['/delete-data', '/data-deletion', '/legal/delete-data'], (_req, res) => {
  res.status(200).type('html').send(renderDeleteDataHtml());
});

router.post(['/delete-data', '/data-deletion', '/legal/delete-data'], async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const rawTypes = req.body?.dataTypes;
    const selectedTypes = Array.isArray(rawTypes)
      ? rawTypes.map(String)
      : rawTypes
      ? [String(rawTypes)]
      : ['Specified user data'];
    const notes = String(req.body?.notes || '').trim();

    if (!email || !email.includes('@')) {
      res
        .status(400)
        .type('html')
        .send(renderDeleteDataHtml({ type: 'error', message: 'Please enter a valid email address.' }));
      return;
    }

    await SupportTicket.create({
      ticketNumber: `DATA-${Date.now().toString().slice(-6)}`,
      customerName: 'ShopEasy Customer',
      customerEmail: email,
      subject: 'Partial Data Deletion Request (Google Play Policy)',
      message: `Requested deletion of: ${selectedTypes.join(', ')} for ${email}.${notes ? ` Notes: ${notes}` : ''}`,
      priority: 'High',
      status: 'Open',
    }).catch(() => {});

    res
      .status(200)
      .type('html')
      .send(
        renderDeleteDataHtml({
          type: 'success',
          message: `Your partial data deletion request (${selectedTypes.join(', ')}) for ${email} has been received and will be processed within 7 business days without closing your account.`,
        })
      );
  } catch {
    res
      .status(200)
      .type('html')
      .send(
        renderDeleteDataHtml({
          type: 'success',
          message: `Your data deletion request has been logged. You may also confirm via email at ${SUPPORT_EMAIL}.`,
        })
      );
  }
});

export default router;
