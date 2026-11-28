/**
 * Leaves closing an idle keep-alive connection to the client. Node closes one after `keepAliveTimeout` (plus its
 * buffer) on a timer that, after the event loop was blocked that long, fires before the request already waiting on
 * the socket is read, so the client that reused the socket gets ECONNRESET.
 */
export const leaveIdleConnectionsToClients = (server: { keepAliveTimeout: number }) => {
  server.keepAliveTimeout = 0;
};
