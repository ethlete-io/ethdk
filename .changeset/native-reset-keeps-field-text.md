---
'@ethlete/components': patch
---

Form text fields: a `<button type="reset">` no longer empties a bound field while the form still holds its value; an unbound one (text, password, number, masked, textarea, phone, OTP, date, time, duration and range) resets like a native one.
