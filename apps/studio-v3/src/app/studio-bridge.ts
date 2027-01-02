import { DOCUMENT, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { defineRootProvider, toInjectFn } from '@ethlete/core';
import {
  catchError,
  concat,
  defer,
  EMPTY,
  filter,
  forkJoin,
  from,
  map,
  merge,
  mergeMap,
  Observable,
  ObservableInput,
  of,
  scan,
  share,
  Subject,
  switchMap,
  take,
  tap,
} from 'rxjs';
import { FixedOrder, FrameError, OrderPlaces } from './canvas-messages';
import { Action, INITIAL, nextId, reduce, stoppableIdOf } from './chat-reduce';
import { chatErrorTextOf, unwrapIpcErrors } from './ipc-error';
import {
  AdoptRequest,
  AgentSettings,
  Answers,
  Chat,
  CommentDraft,
  DataRowEdit,
  MeasuredPlace,
  GuideStep,
  laterStepOf,
  pastedFileOf,
  PickedPicture,
  PickedPictures,
  Product,
  ProjectInfo,
  StudioApi,
  StudioComment,
  StepDirection,
  Steps,
  SdkLeaving,
  StudioEvent,
  ViewChange,
  MissingState,
  StatesAsked,
  ViewState,
  CanvasPlace,
} from './studio-state';
import { zoomKeyOf } from './view-key';

const errorOf = (key: string, error: unknown): Action => {
  console.error(error);

  return { key, type: 'error', text: chatErrorTextOf(error) };
};

class StudioBridge {
  private document = inject(DOCUMENT);
  private api = (() => {
    const exposed = (this.document.defaultView as (Window & { studioV3?: StudioApi }) | null)?.studioV3;
    return exposed ? unwrapIpcErrors(exposed) : null;
  })();
  private requests$ = new Subject<Observable<Action>>();
  private local$ = new Subject<Action>();
  private arrived$ = new Subject<string>();
  private view: ViewState | null = null;

  public readonly available = this.api !== null;
  public readonly canvasUrl = this.api?.canvasUrl ?? 'canvas.html';
  public readonly prototypeWindow = this.api?.prototypeWindow ?? null;
  public readonly fault = this.api?.fault;

  private events$: Observable<StudioEvent> = this.api
    ? new Observable<StudioEvent>((subscriber) => this.api?.onEvent((event) => subscriber.next(event))).pipe(share())
    : EMPTY;

  public readonly orderStepped$ = this.events$.pipe(
    filter((event) => event.type === 'order-stepped'),
    map(({ key }) => key),
  );

  public readonly sectionsStepped$ = this.events$.pipe(filter((event) => event.type === 'sections-stepped'));

  /** A page asked for is read: its state is here, also when that shows another page or nothing new. */
  public readonly pageShown$ = this.events$.pipe(filter((event) => event.type === 'page-shown'));

  public readonly chatAsked$ = this.events$.pipe(
    filter((event) => event.type === 'chat-asked'),
    map(({ key }) => key),
  );

  /** By product and SDK component what leaves its drawings the next time it is opened. */
  public sdkLeaving = toSignal(
    this.events$.pipe(
      filter((event) => event.type === 'sdk-leaving'),
      scan(
        (held, { productId, parts, waiting, choices }) => ({ ...held, [productId]: { parts, waiting, choices } }),
        {} as Record<string, Omit<SdkLeaving, 'type' | 'productId'>>,
      ),
    ),
    { initialValue: {} as Record<string, Omit<SdkLeaving, 'type' | 'productId'>> },
  );

  /** Per chat the steps and writes of the person still running, and the key pressed since: only their end tells what is offered. */
  private running = new Map<string, { count: number; next: StepDirection | null }>();

  private asks$ = new Subject<StatesAsked>();
  /** What a check asks the canvas about its drawings; `asked` is null once the check waits no more. */
  public readonly askedStates$ = this.asks$.asObservable();

  private state = toSignal(
    merge(
      this.events$.pipe(
        filter((event): event is Exclude<StudioEvent, StatesAsked | SdkLeaving> => {
          if (event.type === 'sdk-leaving') return false;
          if (event.type !== 'states-asked') return true;
          if (this.asks$.observed) this.asks$.next(event);
          else if (event.asked) this.answerNamedStates(event.id, []);

          return false;
        }),
      ),
      this.local$,
      this.requests$.pipe(mergeMap((request) => request)),
      this.api ? this.projectRequest(this.api.project()) : of<Action>({ type: 'project', project: null }),
    ).pipe(scan(reduce, INITIAL)),
    { initialValue: INITIAL },
  );

  public project() {
    return this.state().project;
  }

  public loaded() {
    return this.state().loaded;
  }

  public chats() {
    return this.state().chats;
  }

  public openProject() {
    if (this.api) this.requests$.next(this.projectRequest(this.api.openProject()));
  }

  public openInEditor() {
    return this.api?.openInEditor() ?? Promise.resolve();
  }

  public startProduct(base: 'sdk' | null) {
    const key = `new-${Date.now()}`;
    this.local$.next({ key, type: 'open', productId: null, step: 'start' });
    this.call({ key, busy: false }, (api) => api.startChat({ key, base }));

    return key;
  }

  public openProduct(product: Product) {
    const step = laterStepOf(product.step ?? 'start', this.view?.steps[product.id] ?? null);
    const busy = !!this.chats()[product.id]?.busy;
    this.local$.next({ key: product.id, type: 'open', productId: product.id, step });
    this.call({ key: product.id, busy }, (api) => api.watchProduct({ key: product.id, productId: product.id }));
  }

  public agentSettings(claudeConfigDir?: string) {
    return this.api?.agentSettings(claudeConfigDir) ?? Promise.resolve(null);
  }

  public saveAgentSettings(settings: AgentSettings, shownKey: string | null) {
    return this.api?.setAgentSettings(settings, shownKey) ?? Promise.resolve(settings);
  }

  public remembered() {
    return this.view;
  }

  public remember(change: ViewChange) {
    const view = this.view;
    if (view) {
      const { productId, step, pageId, zoom, sections } = change;
      this.view = {
        productId,
        steps: productId && step ? { ...view.steps, [productId]: step } : view.steps,
        zooms:
          productId && step && zoom ? { ...view.zooms, [zoomKeyOf({ productId, step, pageId })]: zoom } : view.zooms,
        sections: productId && sections ? { ...view.sections, [productId]: sections } : view.sections,
      };
    }
    void this.api?.rememberView(change).catch(() => undefined);
  }

  /** Takes a variant over. A pick Studio does not take now goes to `refused` with its sentence; the chat gets it only when that returns false. */
  public adopt(chat: Chat, { refused, ...request }: AdoptRequest & { refused: (text: string) => boolean }) {
    const productId = chat.productId;
    if (!productId) return;

    if (!request.drop) this.local$.next({ key: chat.key, type: 'adopting' });
    this.call({ key: chat.key, busy: chat.busy, refused }, (api) =>
      this.untilEnd(
        chat.key,
        api.adopt({ key: chat.key, productId, ...(chat.pageId ? { pageId: chat.pageId } : {}), ...request }),
      ),
    );
  }

  public step({ key }: Chat, direction: StepDirection) {
    // The chat of a template is as old as its last render: a second click before the next one would step again.
    const chat = this.chats()[key];
    const productId = chat?.productId;
    if (!productId || !chat.steps[direction]) return;

    this.takeStep(chat, (api) =>
      direction === 'undo' ? api.undoState({ key, productId }) : api.redoState({ key, productId }),
    );
  }

  /** `step` for a key: pressed while a step or a write of the person runs, it waits for the end; of several the last one counts. One the working agent keeps closed says why in the chat. */
  public stepByKey(chat: Chat, direction: StepDirection) {
    const running = this.running.get(chat.key);
    if (!running) this.stepOrSayWhy(chat, direction);
    else running.next = direction;
  }

  public goToState({ key }: Chat, state: string) {
    const chat = this.chats()[key];
    const productId = chat?.productId;
    if (!productId) return;

    this.takeStep(chat, (api) => api.goToState({ key, productId, state }));
  }

  /** `failed` runs when the request fails; otherwise `pageShown$` tells its end. */
  public showPage(chat: Chat, { pageId, failed }: { pageId: string; failed: () => void }) {
    const productId = chat.productId;
    if (!productId || !this.api) return failed();
    this.call(chat, (api) =>
      api.showPage({ key: chat.key, productId, pageId }).catch((error: unknown) => {
        failed();
        throw error;
      }),
    );
  }

  public openComponent(productId: string, part: string | null) {
    void this.api?.openComponent({ productId, part });
  }

  public addComment(chat: Chat, comment: CommentDraft) {
    const productId = chat.productId;
    const renamesSeen = chat.renames.length;
    if (productId) this.call(chat, (api) => api.addComment({ key: chat.key, productId, comment, renamesSeen }));
  }

  /** Replaces the placeholder image `id` with the real `file`; every use of the image shows it. */
  public swapImage(chat: Chat, { id, file }: { id: string; file: File }) {
    const productId = chat.productId;
    if (!productId) return;

    this.call(chat, (api) =>
      this.untilEnd(
        chat.key,
        file
          .arrayBuffer()
          .then((buffer) =>
            api.swapImage({ key: chat.key, productId, id, name: file.name, bytes: new Uint8Array(buffer) }),
          ),
      ),
    );
  }

  /** Writes one edit of a data set; every section that repeats over it shows it. */
  public setDataRow(chat: Chat, edit: DataRowEdit) {
    const productId = chat.productId;
    if (productId)
      this.call(chat, (api) => this.untilEnd(chat.key, api.setDataRow({ key: chat.key, productId, ...edit })));
  }

  /** Writes a new order of pieces into the source, or only asks what sets it when the piece keeps its place; a write that is refused for now says why in the chat and gives no reason. */
  public orderPieces(
    { key, productId }: Chat,
    request: Omit<Parameters<StudioApi['orderPieces']>[0], 'key' | 'productId'>,
  ): Observable<{ isWritten: boolean; place?: string; reason?: string; fixed?: FixedOrder; places?: OrderPlaces }> {
    const api = this.api;
    if (!api || !productId) return of({ isWritten: false });
    if (request.from === request.to) {
      const { to: _, ...asked } = request;

      return defer(() => api.fixedPieceOrder({ productId, ...asked })).pipe(
        map((answer) => ({ isWritten: false, ...answer })),
        catchError(() => of({ isWritten: false })),
      );
    }

    const written$ = this.events$.pipe(
      filter((event) => event.type === 'order-written'),
      filter((event) => event.key === key),
      map(({ place }) => ({ isWritten: true, place })),
    );

    return merge(
      written$,
      defer(() => this.untilEnd(key, api.orderPieces({ key, productId, ...request }))),
    ).pipe(
      take(1),
      map((answer) => answer ?? { isWritten: false }),
      catchError((error: unknown) => {
        this.requests$.next(of(errorOf(key, error)));

        return of({ isWritten: false });
      }),
    );
  }

  /** Has the own drawing of a component made from `place`; false when it does not stand there any more, then it is measured again. */
  public placeDrawing({ key, productId }: Chat, place: MeasuredPlace): Observable<boolean> {
    const api = this.api;
    if (!api || !productId) return EMPTY;

    return defer(() => api.placeDrawing({ key, productId, ...place })).pipe(
      mergeMap((answer) => (answer ? of(answer.isDrawn) : EMPTY)),
    );
  }

  /** The answer to `asked`, once per `id`. */
  public answerNamedStates(id: number, missing: MissingState[]) {
    void this.api?.answerNamedStates({ id, missing });
  }

  /** What the canvas process is busy with, answered also while the canvas itself hangs. */
  public canvasWork$(place: CanvasPlace) {
    return defer(() => this.api?.canvasWork(place) ?? of(null)).pipe(catchError(() => of(null)));
  }

  /** Brings the window of Studio to the front, where the desktop allows it. */
  public showStudio() {
    void this.api?.showStudio();
  }

  /** Has the drawings on the canvas shown in the browser states they are marked with. */
  public showBrowserStates() {
    void this.api?.showBrowserStates();
  }

  /** Removes the principle `text` from the brief; new sessions no longer get it. */
  public removePrinciple(chat: Chat, text: string) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'noted', text: `Grundsatz entfernt: „${text}“` });
    this.call(chat, (api) => this.untilEnd(chat.key, api.removePrinciple({ key: chat.key, productId, text })));
  }

  public updateComment(chat: Chat, draft: { id: string; text: string }) {
    const productId = chat.productId;
    if (productId) this.call(chat, (api) => api.updateComment({ key: chat.key, productId, ...draft }));
  }

  public deleteComment(chat: Chat, id: string) {
    const productId = chat.productId;
    if (productId) this.call(chat, (api) => api.deleteComment({ key: chat.key, productId, id }));
  }

  /** Opens the picture dialog; what the person picks goes along with the next message of `chat`. */
  public pickPictures(chat: Chat) {
    const api = this.api;
    if (!api) return;

    this.requests$.next(
      from(api.pickPictures()).pipe(
        tap((paths) => {
          if (paths.length) this.pickedRequest(chat.key, api.readPictures(paths));
        }),
        mergeMap(() => EMPTY),
        catchError((error: unknown) => of(errorOf(chat.key, error))),
      ),
    );
  }

  /** Puts dropped picture files and folders on the next message of `chat`. */
  public dropPictures(chat: Chat, files: File[]) {
    const api = this.api;
    if (!api) return;
    const paths = files.map((file) => api.picturePath(file)).filter(Boolean);
    if (paths.length) this.pickedRequest(chat.key, api.readPictures(paths));
    const loose = files.filter((file) => !api.picturePath(file));
    if (loose.length) this.pastePictures(chat, loose);
  }

  /** Puts files without a path on the next message of `chat`; a picture among them never becomes one of the product. */
  public pastePictures(chat: Chat, files: File[]) {
    const api = this.api;
    if (!api) return;
    const read = files.map((file) =>
      from(file.arrayBuffer()).pipe(
        map((buffer) => ({ name: file.name, bytes: new Uint8Array(buffer) })),
        catchError(() => of({ name: file.name, bytes: null })),
      ),
    );
    const held$ = forkJoin(read).pipe(
      switchMap((read) =>
        forkJoin(read.map((file) => from(api.holdPictures([file])).pipe(map((held) => ({ held, bytes: file.bytes }))))),
      ),
      map((all) => {
        const urls: Record<string, string> = {};
        for (const { held, bytes } of all) {
          for (const { name, pasted } of held.pictures) {
            if (bytes && pasted) urls[pastedFileOf(name)] = URL.createObjectURL(new Blob([bytes]));
          }
        }
        this.local$.next({ key: chat.key, type: 'pasted-shown', urls });

        return {
          pictures: all.flatMap(({ held }) => held.pictures),
          refused: all.flatMap(({ held }) => held.refused ?? []).join(' ') || null,
        };
      }),
    );
    this.pickedRequest(chat.key, held$);
  }

  public dropPasted(chat: Chat, { path, name }: PickedPicture) {
    const url = chat.pastedUrls[pastedFileOf(name)];
    if (url) URL.revokeObjectURL(url);
    this.local$.next({ key: chat.key, type: 'pasted-dropped', path });
  }

  /** Takes the picked files off the next message of `chat`, also those that still arrive. */
  public clearPictures(chat: Chat) {
    this.local$.next({ key: chat.key, type: 'pictures-dropped' });
    this.arrived$.next(chat.key);
  }

  /** Sends the text, the picked pictures and the drafts `comments` as one message; the drafts become sent comments. The chat shows `about` above the text; `lead` goes before it for the agent only. */
  public send(
    chat: Chat,
    message: {
      messageId?: string;
      text: string;
      lead?: string;
      about?: string;
      step: GuideStep | null;
      context: string | null;
      /** The round that waits for a pick, with all its options; only the agent gets it. */
      openRound?: string | null;
      contextSection?: string | null;
      contextComponent?: string | null;
      /** The selector of the marked element; only the agent gets it. */
      contextElement?: string | null;
      /** The errors the frames of the open view show; only the agent gets them. */
      frameErrors?: FrameError[];
      comments?: StudioComment[];
    },
  ) {
    const { text, step, context, contextSection = null, contextComponent = null, comments = [] } = message;
    const frameErrors = message.frameErrors ?? [];
    const about = message.about ?? (contextSection || contextComponent ? context : null);
    const commentIds = comments.map((comment) => comment.id);
    const messageId = message.messageId ?? nextId();
    const held = this.isArriving(chat.key);
    this.local$.next({
      key: chat.key,
      type: 'sent',
      kind: 'user',
      id: messageId,
      text,
      about,
      comments,
      held,
    });
    this.sendWithPicked(chat, {
      messageId,
      held,
      request: (api, { productId, picked }) =>
        api.send({
          key: chat.key,
          productId,
          text,
          lead: message.lead ?? null,
          about,
          step,
          context,
          openRound: message.openRound ?? null,
          contextSection,
          contextComponent,
          contextElement: message.contextElement ?? null,
          renamesSeen: chat.renames.length,
          frameErrors,
          commentIds,
          picked,
          messageId,
        }),
    });
  }

  /** Ends the message the agent of `chat` works on; its text and pictures go back to the chat. */
  public stop({ key }: Chat) {
    const api = this.api;
    // The chat of a template is as old as its last render: a second press before the next one would stop again.
    const chat = this.chats()[key];
    const productId = chat?.productId;
    const id = chat && stoppableIdOf(chat);
    if (!api || !productId || !id || chat.stop?.id === id) return;

    this.local$.next({ key, type: 'stopping', id });
    this.requests$.next(
      from(api.stop({ key, productId, messageId: id })).pipe(
        map((result): Action =>
          result.isStopped
            ? { key, type: 'given-back', text: result.text, pictures: result.pictures }
            : { key, type: 'not-stopped', id },
        ),
        catchError((error: unknown) => from<Action[]>([errorOf(key, error), { key, type: 'not-stopped', id }])),
      ),
    );
  }

  /** Takes the message `id` of `chat` back while it waits for the agent; its text and pictures go back to the chat. */
  public takeBack({ key }: Chat, id: string) {
    const api = this.api;
    const chat = this.chats()[key];
    if (!api || chat?.waiting[id] !== 'waits') return;

    this.local$.next({ key, type: 'taking', id });
    this.requests$.next(
      from(api.takeBack({ key, productId: chat.productId, messageId: id })).pipe(
        map((result): Action =>
          result.isTaken
            ? { key, type: 'given-back', text: result.text, pictures: result.pictures }
            : { key, type: 'not-taken', id },
        ),
        catchError((error: unknown) => from<Action[]>([errorOf(key, error), { key, type: 'not-taken', id }])),
      ),
    );
  }

  public givenBackTaken({ key }: Chat) {
    this.local$.next({ key, type: 'given-back-taken' });
  }

  public answer(chat: Chat, input: { itemId: string; answers: Answers; text: string }) {
    const { itemId, answers, text } = input;
    const item = chat.items.find(({ id }) => id === itemId);
    const pictureQuestion = item?.kind === 'questions' && item.set.picturesFor ? item.set.questions[0] : undefined;
    const skipsPictures = pictureQuestion && answers[pictureQuestion.id]?.[0] === 'skip';
    const held = this.isArriving(chat.key);
    this.local$.next({ key: chat.key, type: 'answered', itemId, answers, held });
    this.sendWithPicked(chat, {
      messageId: itemId,
      held,
      goes: (picture) => !skipsPictures || !!picture.isText,
      request: (api, { productId, picked }) =>
        api.answer({ key: chat.key, productId, answers, text, picked, messageId: itemId }),
    });
  }

  public answerNextPage(chat: Chat, { itemId, answers }: { itemId: string; answers: Answers }) {
    const productId = chat.productId;
    if (!productId) return;

    this.local$.next({ key: chat.key, type: 'next-page-answered', itemId, answers });
    this.call(chat, (api) => api.answerNextPage({ key: chat.key, productId, answers }));
  }

  /** Hands the agent the answers to questions asked beside a drawing. */
  public answerBeside(chat: Chat, { itemId, answers }: { itemId: string; answers: Answers }) {
    const { key, productId } = chat;
    const item = chat.items.find(({ id }) => id === itemId);
    if (!productId || item?.kind !== 'questions') return;

    this.local$.next({ key, type: 'next-page-answered', itemId, answers });
    this.call(chat, (api) => api.answerBeside({ key, productId, set: item.set, answers }));
  }

  private untilEnd<T>(key: string, work: Promise<T>) {
    const running = this.running.get(key) ?? { count: 0, next: null };
    running.count++;
    this.running.set(key, running);

    return work.finally(() => {
      running.count--;
      if (running.count) return;
      this.running.delete(key);
      const chat = this.chats()[key];
      if (chat && running.next) this.stepOrSayWhy(chat, running.next);
    });
  }

  private stepOrSayWhy(chat: Chat, direction: StepDirection) {
    const current = this.chats()[chat.key];
    const text = current?.steps.offSteps?.[direction];
    if (current && !text && direction === 'undo' && !current.steps.undo) return this.undoUnoffered(current);
    if (!current || !text) return this.step(chat, direction);
    const last = current.items.at(-1);
    if (last?.kind !== 'error' || last.text !== text) this.local$.next({ key: chat.key, type: 'error', text });
  }

  /** The page shows an edit from outside before the state that offers its undo arrives, so an undo key that is not offered is asked for all the same. */
  private undoUnoffered(chat: Chat) {
    const { key, productId } = chat;
    if (productId) this.takeStep(chat, (api) => api.undoState({ key, productId, isOffered: false }));
  }

  private takeStep(chat: Chat, step: (api: StudioApi) => Promise<Steps>) {
    const { key } = chat;
    if (chat.stepping) return;

    this.local$.next({ key, type: 'stepping', stepping: true });
    this.call(chat, (api) =>
      this.untilEnd(
        key,
        step(api)
          .then(() => undefined)
          .finally(() => this.local$.next({ key, type: 'stepping', stepping: false })),
      ),
    );
  }

  private isArriving(key: string) {
    return !!this.chats()[key]?.arriving.length;
  }

  /** Calls `request` with the picked files that go along with message `messageId`; a `held` one once all given files are there. */
  private sendWithPicked(
    before: Chat,
    {
      messageId,
      held,
      goes = () => true,
      request,
    }: {
      messageId: string;
      held: boolean;
      goes?: (file: PickedPicture) => boolean;
      request: (api: StudioApi, given: { productId: string | null; picked: PickedPicture[] }) => Promise<void>;
    },
  ) {
    const { key } = before;
    const deliver = () => {
      const chat = this.chats()[key];
      if (!chat?.items.some(({ id }) => id === messageId)) {
        if (held) this.call(chat ?? before, (api) => api.letPlaceGo({ key, messageId }));

        return;
      }
      const picked = chat.picked.pictures.filter(goes);
      this.local$.next({ key, type: 'pictures-taken', messageId, taken: picked, held });
      this.call(held ? chat : before, (api) => request(api, { productId: chat.productId, picked }));
    };
    if (!held) {
      deliver();

      return;
    }
    this.call(before, (api) => api.holdPlace({ key, messageId }));
    this.requests$.next(
      this.arrived$.pipe(
        filter((arrived) => arrived === key && !this.isArriving(key)),
        take(1),
        tap(deliver),
        mergeMap(() => EMPTY),
      ),
    );
  }

  private pickedRequest(key: string, request: ObservableInput<PickedPictures>) {
    const id = nextId();
    this.local$.next({ key, type: 'pictures-arriving', id });
    this.requests$.next(
      concat(
        from(request).pipe(
          map((picked): Action => ({ key, type: 'pictures-picked', id, picked })),
          catchError((error: unknown) => of(errorOf(key, error))),
        ),
        defer(() => {
          this.local$.next({ key, type: 'pictures-arrived', id });
          this.arrived$.next(key);

          return EMPTY;
        }),
      ),
    );
  }

  /** `chat` as it was before the request: one that fails beside a working agent leaves the agent shown as working. */
  private call(
    { key, busy, refused }: Pick<Chat, 'key' | 'busy'> & { refused?: (text: string) => boolean },
    request: (api: StudioApi) => Promise<void>,
  ) {
    const api = this.api;
    if (!api) return;

    this.requests$.next(
      from(request(api)).pipe(
        mergeMap(() => EMPTY as Observable<Action>),
        catchError((error: unknown) => {
          const isRefused =
            !!refused && error instanceof Error && error.name === 'PickNotTakenError' && refused(error.message);

          return from<Action[]>([
            ...(isRefused ? [] : [errorOf(key, error)]),
            ...(busy ? [] : [{ key, type: 'busy' as const, busy: false }]),
          ]);
        }),
      ),
    );
  }

  private projectRequest(request: Promise<ProjectInfo | null>): Observable<Action> {
    return from(request).pipe(
      tap((project) => {
        this.view = project?.view ?? null;
      }),
      map((project): Action => ({ type: 'project', project })),
      catchError(() => of<Action>({ type: 'project', project: null })),
    );
  }
}

const STUDIO_BRIDGE_DEF = /* @__PURE__ */ defineRootProvider(() => new StudioBridge());

export const injectStudioBridge = /* @__PURE__ */ toInjectFn(STUDIO_BRIDGE_DEF);
