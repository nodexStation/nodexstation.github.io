/* NodeX Receptionist Lite — embeddable chat receptionist widget.
   One file, no backend, nothing leaves the visitor's browser except
   the booking/message email they choose to send (mailto:).
   Usage on any website:
     <script src="https://nodexstation.github.io/ai-receptionist/lite/widget.js"></script>
     <script>
       NodeXReceptionist.init({
         email: "reception@yourclinic.com",
         business: {
           name: "Bright Smile Dental",
           city: "Norwich",
           address: "24 Castle Meadow, Norwich NR1 3DH",
           hoursText: "Monday–Friday 8:30am–5:30pm, Saturday 9am–1pm, Sunday closed",
           hours: { 0: null, 1: [510, 1050], 2: [510, 1050], 3: [510, 1050],
                    4: [510, 1050], 5: [510, 1050], 6: [540, 780] },
           services: [
             { key: ["check-up", "checkup", "examination"], name: "Check-up & clean", price: "£55" },
             { key: ["whitening", "whiten"], name: "Teeth whitening", price: "£249" }
           ],
           emergencyPrice: "£75",
           emergencyAdvice: "if you're in severe pain or have swelling, please call NHS 111 for urgent advice."
         }
       });
     </script>
   The brain is DOM-free and testable: NodeXReceptionist.createBrain(config). */
(function (root) {
  "use strict";

  var DEFAULT_BUSINESS = {
    name: "Bright Smile Dental",
    city: "Norwich",
    address: "24 Castle Meadow, Norwich NR1 3DH",
    hoursText: "Monday–Friday 8:30am–5:30pm, Saturday 9am–1pm, Sunday closed",
    hours: { 0: null, 1: [510, 1050], 2: [510, 1050], 3: [510, 1050],
             4: [510, 1050], 5: [510, 1050], 6: [540, 780] },
    services: [
      { key: ["check-up", "checkup", "check up", "examination", "exam"], name: "Check-up & clean", price: "£55" },
      { key: ["hygien", "clean"], name: "Hygiene appointment", price: "£65" },
      { key: ["filling"], name: "White fillings", price: "from £95" },
      { key: ["whitening", "whiten"], name: "Teeth whitening", price: "£249" },
      { key: ["emergency", "urgent"], name: "Emergency appointment", price: "£75" },
      { key: ["child", "kid"], name: "Children's check-up", price: "£35" },
      { key: ["invisalign", "brace", "straighten"], name: "Invisalign consultation", price: "free" }
    ],
    emergencyPrice: "£75",
    emergencyAdvice: "if you're in severe pain or have swelling, please call NHS 111 for urgent advice."
  };

  function mergeBusiness(given) {
    var out = {};
    var k;
    for (k in DEFAULT_BUSINESS) out[k] = DEFAULT_BUSINESS[k];
    if (given) for (k in given) out[k] = given[k];
    return out;
  }

  function createBrain(businessIn, options) {
    var B = mergeBusiness(businessIn);
    options = options || {};
    var nowFn = options.now || function () { return new Date(); };
    var afterHoursOverride = null;
    var flow = null, step = null, data = {}, pendingOffer = null;
    var lastBooking = null, lastMessage = null;

    function isOpenAt(date) {
      var day = B.hours[date.getDay()];
      if (!day) return false;
      var mins = date.getHours() * 60 + date.getMinutes();
      return mins >= day[0] && mins < day[1];
    }
    function isOpen() {
      if (afterHoursOverride === true) return false;
      if (afterHoursOverride === false) return true;
      return isOpenAt(nowFn());
    }
    function findService(text) {
      var t = text.toLowerCase();
      for (var i = 0; i < B.services.length; i++) {
        var s = B.services[i];
        for (var j = 0; j < s.key.length; j++) {
          if (t.indexOf(s.key[j]) !== -1) return s;
        }
      }
      return null;
    }
    function servicesList() {
      var lines = B.services.map(function (s) { return "• " + s.name + " — " + s.price; });
      return "Here are our main services and prices:\n" + lines.join("\n") +
        "\n\nWant me to book any of these for you?";
    }
    function hoursAnswer(text) {
      var t = text.toLowerCase();
      if (/\bsaturday\b|\bsat\b/.test(t)) return "On Saturdays we're open 9am–1pm.";
      if (/\bsunday\b|\bsun\b/.test(t)) return "We're closed on Sundays. We're open Monday–Friday 8:30am–5:30pm and Saturday 9am–1pm.";
      if (/\b(friday|monday|tuesday|wednesday|thursday|weekday)\b/.test(t)) return "Monday to Friday we're open 8:30am–5:30pm.";
      if (/close|closing/.test(t)) return "We close at 5:30pm Monday–Friday, and at 1pm on Saturdays. We're closed on Sundays.";
      return "We're open " + B.hoursText + ".";
    }
    function looksLikePhone(text) {
      var digits = text.replace(/\D/g, "");
      return digits.length >= 7 && digits.length <= 15;
    }
    function mentionsSunday(text) { return /\bsunday\b|\bsun\b/.test(text.toLowerCase()); }
    function parseTimeOk(text) {
      var t = text.toLowerCase();
      if (/\b(morning|afternoon|evening|lunchtime|any time|anytime)\b/.test(t)) return true;
      if (/\b\d{1,2}(:\d{2})?\s*(am|pm)\b/.test(t)) return true;
      if (/\b([01]?\d|2[0-3]):[0-5]\d\b/.test(t)) return true;
      return false;
    }
    function isYes(text) { return /^(yes|yeah|yep|yup|sure|ok|okay|please|confirm|correct|that's right|that is right|perfect|sounds good)\b/.test(text.toLowerCase().trim()); }
    function isNo(text) { return /^(no|nope|nah|not|never mind|cancel|stop)\b/.test(text.toLowerCase().trim()); }

    function greeting() {
      if (isOpen()) {
        return "Hi, welcome to " + B.name + "! I'm the receptionist — I can answer questions about our services and prices, book you an appointment, or take a message for the team. How can I help?";
      }
      return "Hi, welcome to " + B.name + "! We're closed right now (open " + B.hoursText + "), but I can still help — I can answer questions, take a booking request, or take a message for the team. How can I help?";
    }
    function startBooking(service) {
      flow = "booking"; step = "name"; data = { service: service ? service.name : null };
      return ["Great — I can book that for you. What name should I put the appointment under?"];
    }
    function startMessage(reason) {
      flow = "message"; step = "name"; data = {};
      var intro = reason === "busy"
        ? "The team is with a patient right now, but I can take a message and they will get back to you. What's your name?"
        : "Of course — I'll take a message for the team. What's your name?";
      return [intro];
    }
    function bookingSummary() {
      var lines = ["Here's your booking request:", "• Name: " + data.name, "• Phone: " + data.phone,
        "• Day: " + data.day, "• Time: " + data.time];
      if (data.service) lines.splice(1, 0, "• For: " + data.service);
      lines.push("", "Shall I confirm this booking?");
      return lines.join("\n");
    }
    function handleBooking(text) {
      var t = text.trim();
      if (step === "name") {
        if (t.length < 2) return ["Could you tell me your full name, so we know who the appointment is for?"];
        data.name = t; step = "phone";
        return ["Thanks, " + data.name.split(" ")[0] + ". What's the best phone number to reach you on?"];
      }
      if (step === "phone") {
        if (!looksLikePhone(t)) return ["That doesn't look like a phone number — could you check it and try again? A mobile number is fine."];
        data.phone = t; step = "day";
        return ["Thanks. Which day suits you best? We're open Monday–Friday and Saturday mornings (closed Sundays)."];
      }
      if (step === "day") {
        if (mentionsSunday(t)) return ["We're closed on Sundays, I'm afraid — would another day work for you?"];
        data.day = t; step = "time";
        return ["And what time on " + data.day + " would suit you — for example 10am, or just “morning” or “afternoon”?"];
      }
      if (step === "time") {
        if (!parseTimeOk(t)) return ["I didn't quite catch a time there — could you give me one like 10:30am, 2pm, or just “morning” or “afternoon”?"];
        data.time = t; step = "confirm";
        return [bookingSummary()];
      }
      if (step === "confirm") {
        if (isYes(t)) {
          var open = isOpen();
          lastBooking = { service: data.service || null, name: data.name, phone: data.phone, day: data.day, time: data.time };
          flow = null; step = null;
          var done = "Done — your booking request is confirmed.\n\n" +
            "• " + (data.service ? data.service + " — " : "") + data.day + ", " + data.time + "\n" +
            "• Name: " + data.name + " · Phone: " + data.phone + "\n\n" +
            (open ? "The team will call you shortly to confirm. Is there anything else I can help with?"
                  : "We're closed right now, so the team will call you first thing when we're back open to confirm. Is there anything else I can help with?");
          data = {};
          return [done];
        }
        if (isNo(t)) { flow = null; step = null; data = {}; return ["No problem — the booking isn't confirmed. Would you like to start a new booking, or is there something else I can help with?"]; }
        return ["Just to check — shall I confirm this booking? A quick “yes” or “no” is fine."];
      }
      flow = null; step = null;
      return ["Let's start over — how can I help?"];
    }
    function handleMessage(text) {
      var t = text.trim();
      if (step === "name") {
        if (t.length < 2) return ["Could you tell me your name, so the team knows who the message is from?"];
        data.name = t; step = "text";
        return ["Thanks, " + data.name.split(" ")[0] + ". What's the message?"];
      }
      if (step === "text") {
        if (t.length < 3) return ["Could you tell me a little more, so the team knows what it's about?"];
        data.text = t; step = "confirm";
        return ["Here's the message I'll pass on:\n\n“" + data.text + "” — " + data.name + "\n\nShall I send it?"];
      }
      if (step === "confirm") {
        if (isYes(t)) {
          lastMessage = { name: data.name, text: data.text };
          flow = null; step = null; data = {};
          return ["Message sent — the team will get back to you as soon as they can. Is there anything else I can help with?"];
        }
        if (isNo(t)) { step = "text"; return ["No problem — what would you like the message to say instead?"]; }
        return ["Just to check — shall I send that message? A quick “yes” or “no” is fine."];
      }
      flow = null; step = null;
      return ["Let's start over — how can I help?"];
    }

    function respond(rawText) {
      var text = (rawText || "").trim();
      if (!text) return [];
      var t = text.toLowerCase();
      if (flow && /\b(cancel|stop|start over|restart|never mind|forget it)\b/.test(t)) {
        flow = null; step = null; data = {};
        return ["No problem — let's start fresh. How can I help?"];
      }
      if (flow === "booking") return handleBooking(text);
      if (flow === "message") return handleMessage(text);
      if (pendingOffer === "booking") {
        if (isYes(t)) { pendingOffer = null; return startBooking(null); }
        if (isNo(t)) { pendingOffer = null; return ["No problem — is there anything else I can help with?"]; }
        pendingOffer = null;
      }
      if (/\b(emergency|toothache|tooth ache|pain|hurts|hurting|broken tooth|chipped tooth|swollen|bleeding|abscess)\b/.test(t)) {
        var replies = ["I'm sorry to hear that — let's get you seen quickly. We keep same-day emergency appointments (" + B.emergencyPrice + ")."];
        if (isOpen()) { replies.push("I can book you an emergency appointment now — shall I?"); }
        else { replies.push("We're closed right now, so " + B.emergencyAdvice + " I can still book you an emergency appointment for when we're next open — shall I?"); }
        pendingOffer = "booking";
        return replies;
      }
      if (/\b(book|booking|appointment|reserve|see (a|the) dentist|check-up|checkup)\b/.test(t)) {
        return startBooking(findService(text));
      }
      if (/\b(message|leave (a )?note|call me back|call back|speak to (someone|a person|a human|the dentist)|talk to (someone|a person|a human|the dentist)|real person|human)\b/.test(t)) {
        return startMessage(/\b(dentist|someone|person|human)\b/.test(t) ? "busy" : null);
      }
      if (/\b(price|pricing|cost|how much|charge|fee|fees)\b/.test(t) || /\bwhat.*(cost|charge)\b/.test(t)) {
        var svc = findService(text);
        if (svc) { pendingOffer = "booking"; return ["Our " + svc.name + " is " + svc.price + ". Would you like me to book one for you, or see the full price list?"]; }
        pendingOffer = "booking";
        return [servicesList()];
      }
      if (/\b(service|services|treatment|treatments|offer|do you do|what do you)\b/.test(t)) {
        pendingOffer = "booking";
        return [servicesList()];
      }
      if (/\b(open|opening|close|closing|hours|when are you|what time)\b/.test(t)) {
        var open = isOpen();
        return [hoursAnswer(text) + (open ? " We're open right now — how can I help?" : " We're closed at the moment, but I can still take a booking or a message for you.")];
      }
      if (/\b(where|location|address|directions|find you|parking|park)\b/.test(t)) {
        pendingOffer = "booking";
        return ["You'll find us at " + B.address + ". Would you like to book an appointment while you're here?"];
      }
      if (/^(hi|hello|hey|good (morning|afternoon|evening)|hiya)\b/.test(t)) return [greeting()];
      if (/\b(thank|thanks|cheers)\b/.test(t)) return ["You're welcome! Is there anything else I can help with?"];
      if (/\b(bye|goodbye|see you|that's all|nothing else)\b/.test(t)) return ["Thanks for getting in touch — take care, and we hope to see you at " + B.name + " soon!"];
      return ["I don't have the answer to that one — I only know about our services, prices, opening hours and bookings. Would you like to leave a message for the team, or shall I show you our services and prices?"];
    }

    return {
      business: B,
      greeting: greeting,
      isOpen: isOpen,
      isOpenAt: isOpenAt,
      respond: respond,
      lastBooking: function () { return lastBooking; },
      lastMessage: function () { return lastMessage; },
      setAfterHours: function (on) { afterHoursOverride = on === true ? true : (on === false ? false : null); },
      reset: function () { flow = null; step = null; data = {}; pendingOffer = null; lastBooking = null; lastMessage = null; }
    };
  }

  /* ── Widget DOM glue (browser only) ─────────────────────────────── */
  var CSS = [
    ".nxr-fab{position:fixed;right:18px;bottom:18px;z-index:9998;width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;background:#dc5000;color:#fff;font-size:26px;line-height:1;box-shadow:0 8px 24px rgba(0,0,0,.3)}",
    ".nxr-panel{position:fixed;right:18px;bottom:88px;z-index:9999;width:min(360px,calc(100vw - 36px));height:min(560px,calc(100vh - 120px));display:none;flex-direction:column;background:#fff;color:#241a12;border:1px solid #e5e0d8;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.28);overflow:hidden;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}",
    ".nxr-panel.open{display:flex}",
    ".nxr-head{background:#100904;color:#fff;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;gap:8px}",
    ".nxr-head b{display:block;font-size:15px}",
    ".nxr-head span{font-size:12px;opacity:.85}",
    ".nxr-close{background:none;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1}",
    ".nxr-log{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#faf7f2}",
    ".nxr-msg{max-width:85%;padding:10px 12px;border-radius:12px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word}",
    ".nxr-msg.bot{background:#fff;border:1px solid #e5e0d8;align-self:flex-start}",
    ".nxr-msg.user{background:#dc5000;color:#fff;align-self:flex-end}",
    ".nxr-msg .nxr-label{display:block;font-size:11px;opacity:.7;margin-bottom:3px}",
    ".nxr-chips{display:flex;flex-wrap:wrap;gap:6px;padding:0 14px 10px;background:#faf7f2}",
    ".nxr-chip{border:1px solid #d8cfc2;background:#fff;border-radius:999px;padding:6px 10px;font-size:12px;cursor:pointer}",
    ".nxr-form{display:flex;gap:8px;padding:12px;border-top:1px solid #e5e0d8;background:#fff}",
    ".nxr-form input{flex:1;border:1px solid #d8cfc2;border-radius:10px;padding:10px;font-size:14px;min-width:0;background:#fff;color:#241a12}",
    ".nxr-form button{border:0;border-radius:10px;background:#dc5000;color:#fff;padding:10px 14px;font-size:14px;cursor:pointer}",
    ".nxr-mail{display:block;margin:0 14px 12px;text-align:center;font-size:13px;color:#dc5000}",
    ".nxr-note{font-size:11px;color:#888;padding:0 14px 10px;background:#faf7f2}"
  ].join("\n");

  function init(options) {
    if (typeof document === "undefined") return null;
    options = options || {};
    var brain = createBrain(options.business, options);
    try {
      var qs = new URLSearchParams(window.location.search);
      if (qs.get("nxr_afterhours") === "1") brain.setAfterHours(true);
      else if (qs.get("nxr_open") === "1") brain.setAfterHours(false);
    } catch (e) {}
    var email = options.email || "";
    var style = document.createElement("style");
    style.textContent = CSS;
    document.head.appendChild(style);

    var fab = document.createElement("button");
    fab.className = "nxr-fab";
    fab.type = "button";
    fab.setAttribute("aria-label", "Chat with " + brain.business.name);
    fab.textContent = "💬";
    document.body.appendChild(fab);

    var panel = document.createElement("div");
    panel.className = "nxr-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Chat with " + brain.business.name);
    panel.innerHTML =
      '<div class="nxr-head"><div><b></b><span></span></div><button class="nxr-close" type="button" aria-label="Close chat">×</button></div>' +
      '<div class="nxr-log"></div>' +
      '<div class="nxr-chips">' +
      '<button type="button" class="nxr-chip" data-q="What are your opening hours?">Opening hours</button>' +
      '<button type="button" class="nxr-chip" data-q="What services do you offer and how much do they cost?">Services &amp; prices</button>' +
      '<button type="button" class="nxr-chip" data-q="I\'d like to book an appointment">Book an appointment</button>' +
      '<button type="button" class="nxr-chip" data-q="I\'d like to leave a message">Leave a message</button>' +
      '</div>' +
      '<form class="nxr-form"><input type="text" autocomplete="off" placeholder="Type a message…" maxlength="500"><button type="submit">Send</button></form>' +
      '<a class="nxr-mail" href="#" style="display:none">Send this booking to the clinic →</a>' +
      '<p class="nxr-note">Demo widget — bookings are sent by email, nothing is stored online.</p>';
    document.body.appendChild(panel);

    var headName = panel.querySelector(".nxr-head b");
    var headStatus = panel.querySelector(".nxr-head span");
    var log = panel.querySelector(".nxr-log");
    var form = panel.querySelector(".nxr-form");
    var input = panel.querySelector(".nxr-form input");
    var mailLink = panel.querySelector(".nxr-mail");
    headName.textContent = brain.business.name;

    function updateStatus() {
      headStatus.textContent = brain.isOpen() ? "Open now · replies instantly" : "Closed now · still answering & taking bookings";
    }
    function addMsg(text, who) {
      var div = document.createElement("div");
      div.className = "nxr-msg " + who;
      var label = document.createElement("span");
      label.className = "nxr-label";
      label.textContent = who === "bot" ? brain.business.name : "You";
      div.appendChild(label);
      div.appendChild(document.createTextNode(text));
      log.appendChild(div);
      log.scrollTop = log.scrollHeight;
    }
    function botSay(replies) {
      var i = 0;
      function next() {
        if (i >= replies.length) { refreshMailLink(); return; }
        var typing = document.createElement("div");
        typing.className = "nxr-msg bot";
        typing.textContent = "Typing…";
        log.appendChild(typing);
        log.scrollTop = log.scrollHeight;
        var reply = replies[i]; i++;
        setTimeout(function () {
          typing.remove();
          addMsg(reply, "bot");
          setTimeout(next, 300);
        }, 500 + Math.min(reply.length * 5, 800));
      }
      next();
    }
    function refreshMailLink() {
      var booking = brain.lastBooking();
      var message = brain.lastMessage();
      if (!email) { mailLink.style.display = "none"; return; }
      if (booking) {
        var subject = encodeURIComponent("Booking request — " + booking.name);
        var body = encodeURIComponent("Hi " + brain.business.name + ",\n\nPlease book:\n" +
          (booking.service ? "Service: " + booking.service + "\n" : "") +
          "Name: " + booking.name + "\nPhone: " + booking.phone +
          "\nDay: " + booking.day + "\nTime: " + booking.time + "\n\nSent from your website receptionist.");
        mailLink.href = "mailto:" + email + "?subject=" + subject + "&body=" + body;
        mailLink.textContent = "Send this booking to the clinic →";
        mailLink.style.display = "block";
      } else if (message) {
        var mSubject = encodeURIComponent("Message for " + brain.business.name + " — " + message.name);
        var mBody = encodeURIComponent("Message from " + message.name + ":\n\n" + message.text + "\n\nSent from your website receptionist.");
        mailLink.href = "mailto:" + email + "?subject=" + mSubject + "&body=" + mBody;
        mailLink.textContent = "Send this message to the clinic →";
        mailLink.style.display = "block";
      }
    }
    function userSay(text) {
      addMsg(text, "user");
      botSay(brain.respond(text));
    }
    function boot() {
      log.innerHTML = "";
      brain.reset();
      updateStatus();
      mailLink.style.display = "none";
      setTimeout(function () { botSay([brain.greeting()]); }, 350);
    }

    fab.addEventListener("click", function () {
      var opening = !panel.classList.contains("open");
      panel.classList.toggle("open", opening);
      if (opening && !log.hasChildNodes()) boot();
      else if (opening) input.focus();
    });
    panel.querySelector(".nxr-close").addEventListener("click", function () { panel.classList.remove("open"); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = input.value.trim();
      if (!text) return;
      input.value = "";
      userSay(text);
      input.focus();
    });
    panel.querySelectorAll("[data-q]").forEach(function (btn) {
      btn.addEventListener("click", function () { userSay(btn.getAttribute("data-q")); input.focus(); });
    });
    return { brain: brain, open: function () { panel.classList.add("open"); if (!log.hasChildNodes()) boot(); } };
  }

  root.NodeXReceptionist = { createBrain: createBrain, init: init, defaultBusiness: DEFAULT_BUSINESS };
})(typeof window !== "undefined" ? window : this);

if (typeof module !== "undefined" && module.exports) {
  module.exports = this.NodeXReceptionist || (typeof window !== "undefined" && window.NodeXReceptionist);
}
