"use strict";

// Local PDF generation is loaded only when the customer requests an invoice.
const sessionInvoice = (() => {
  let loading;
  function loadPDF() {
    if (!loading) loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "assets/vendor/pdf-lib.js";
      script.onload = () => resolve(window.PDFLib);
      script.onerror = () => { loading = null; script.remove(); reject(new Error("PDF unavailable")); };
      document.head.append(script);
    });
    return loading;
  }

  function hasAmount(booking) {
    return Number.isSafeInteger(booking.price_minor) && booking.price_minor >= 0 && /^[A-Z]{3}$/.test(booking.currency);
  }

  async function generate(booking) {
    if (!hasAmount(booking)) throw new Error("Missing price");
    const { PDFDocument, StandardFonts, rgb } = await loadPDF();
    const doc = await PDFDocument.create();
    doc.setTitle("AnyBirdie session invoice");
    doc.setAuthor("AnyBirdie");
    const page = doc.addPage([595, 842]);
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const ink = rgb(.08, .09, .09), grey = rgb(.36, .37, .37), sand = rgb(.72, .66, .55);
    const clean = value => String(value).replace(/\s+/g, " ").trim();
    function text(value, x, y, size = 11, font = regular, color = ink, right = false) {
      const label = clean(value);
      const width = font.widthOfTextAtSize(label, size);
      page.drawText(label, { x: right ? x - width : x, y, size, font, color });
    }
    function rule(y) {
      page.drawLine({ start: { x: 48, y }, end: { x: 547, y }, thickness: .65, color: rgb(.83, .83, .81) });
    }
    function heading(value, x, y) { text(value, x, y, 9, bold, grey); }

    // Keep the original outlined wordmark. All invoice fields are selected
    // explicitly so a management link or private token never enters the PDF.
    const logo = document.querySelector("#home .brand .charcoal");
    const canvas = document.createElement("canvas");
    canvas.width = 660;
    canvas.height = 160;
    try {
      await logo.decode();
      canvas.getContext("2d").drawImage(logo, 0, 0, canvas.width, canvas.height);
      const mark = await doc.embedPng(canvas.toDataURL());
      page.drawImage(mark, { x: 48, y: 763, width: 112, height: 27 });
    } catch { text("AnyBirdie", 48, 766, 22, bold); }
    const date = day => pretty(day, { day: "numeric", month: "long", year: "numeric" });
    const cancelled = booking.status === "cancelled";
    const payment = booking.payment_status || "";
    const paymentText = { paid: "Paid", pay_at_venue: "Payment at venue", unpaid: "Unpaid",
      refunded: "Refunded", refund_pending: "Refund pending", refund_failed: "Refund failed",
      no_payment_required: "No payment required", pending: "Pending" };
    const price = priceLabel(booking);
    const duration = durationLabel((Date.parse(booking.end_time) - Date.parse(booking.start_time)) / 60000);
    const reference = booking.id.replace(/[^A-Za-z0-9_-]/g, "");
    text("Singapore", 547, 781, 11, bold, ink, true);
    text("team@anybirdie.com", 547, 764, 11, regular, grey, true);
    rule(736);
    text("Session invoice", 48, 668, 32, bold);
    text(cancelled ? "CANCELLED" : "CONFIRMED", 547, 673, 10, bold, grey, true);
    heading("INVOICE REFERENCE", 48, 621);
    const number = "AB-" + reference;
    text(number, 48, 601, Math.min(11, 307 / regular.widthOfTextAtSize(number, 1)));
    heading("GENERATED", 389, 621);
    text(date(today()), 389, 601);
    page.drawRectangle({ x: 48, y: 500, width: 499, height: 64, color: rgb(.964, .96, .945) });
    page.drawRectangle({ x: 48, y: 500, width: 3, height: 64, color: sand });
    heading("SESSION DATE", 63, 540);
    text(date(localStamp(booking.start_time).slice(0, 10)), 63, 519, 12, bold);
    heading("SINGAPORE TIME", 274, 540);
    text(lineRange(booking), 274, 519, 12, bold);
    heading("DURATION", 465, 540);
    text(duration, 465, 519, 12, bold);
    heading("SESSION", 48, 450);
    text("AMOUNT", 547, 450, 9, bold, grey, true);
    rule(436);
    const service = clean(booking.service_name);
    try {
      const size = Math.min(13, 350 / bold.widthOfTextAtSize(service, 1));
      if (size < 9) throw new Error("Long service name");
      text(service, 48, 406, size, bold);
    } catch {
      // Preserve names outside the built-in PDF fonts' Latin character set.
      canvas.width = 1400;
      canvas.height = 110;
      const ctx = canvas.getContext("2d");
      ctx.font = "bold 52px Arial, sans-serif";
      ctx.fillText(service, 0, 68, 1396);
      const name = await doc.embedPng(canvas.toDataURL());
      page.drawImage(name, { x: 48, y: 395, width: 350, height: 27.5 });
    }
    text(price, 547, 406, 13, regular, ink, true);
    rule(374);
    text(cancelled ? "Original session total" : "Invoice total", 48, 336, 14, bold);
    text(price, 547, 334, 20, bold, ink, true);
    heading("PAYMENT STATUS", 48, 273);
    text(Object.hasOwn(paymentText, payment) ? paymentText[payment] : "Check with AnyBirdie", 48, 252, 12);
    if (cancelled) text("This session was cancelled. Contact AnyBirdie for any refund details.", 48, 221, 11, regular, grey);
    rule(94);
    text("AnyBirdie", 48, 64, 11, bold);
    text("anybirdie.com", 547, 64, 10, regular, grey, true);
    return new Blob([await doc.save()], { type: "application/pdf" });
  }
  return { hasAmount, generate };
})();
