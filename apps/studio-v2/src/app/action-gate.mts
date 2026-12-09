import { EMPTY, finalize, type Observable } from 'rxjs';

/** Lets one request run at a time: a request started while another runs is not sent. */
export const createActionGate = () => {
  let running = false;

  return {
    running: () => running,
    run: <T,>(request: () => Observable<T>): Observable<T> => {
      if (running) return EMPTY;

      running = true;

      return request().pipe(finalize(() => (running = false)));
    },
  };
};
