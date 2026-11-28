---
'@ethlete/studio': patch
---

The design server no longer closes idle keep-alive connections itself. After its event loop was blocked past Node's
idle timeout, the close fired before the waiting request was read, and a client that reused the socket got
ECONNRESET.
