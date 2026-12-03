#import <AppKit/AppKit.h>
#import <dlfcn.h>

@protocol SimDevice
- (NSUUID *)UDID;
- (NSUInteger)state;
@end

@protocol SimDeviceSet
- (NSArray<id<SimDevice>> *)devices;
@end

@protocol SimServiceContext
+ (id<SimServiceContext>)sharedServiceContextForDeveloperDir:(NSString *)directory error:(NSError **)error;
- (id<SimDeviceSet>)defaultDeviceSetWithError:(NSError **)error;
@end

@protocol SimHIDClient
- (id<SimHIDClient>)initWithDevice:(id<SimDevice>)device error:(NSError **)error;
- (void)sendWithMessage:(void *)message
           freeWhenDone:(BOOL)freeWhenDone
        completionQueue:(dispatch_queue_t)queue
             completion:(void (^)(NSError *))completion;
@end

typedef void *(*MakeTouch)(CGPoint *, CGPoint *, uint32_t, NSEventType, CGSize, uint32_t);

enum {
    SimDeviceBooted = 3,
    IndigoDigitizerTarget = 0x32,
    IndigoLeftEdge = 2,
    IndigoHeaderSize = 0x20,
    IndigoPayloadSize = 0x90,
    IndigoSizeOffset = 0x18,
    IndigoTypeOffset = 0x1c,
    IndigoTouchOffset = 0x10,
    IndigoSingleTouch = 2,
};

static void *makeSingleTouch(MakeTouch makeTouch, CGPoint position, NSEventType event) {
    unsigned char *source = makeTouch(&position, NULL, IndigoDigitizerTarget, event, CGSizeMake(1, 1), IndigoLeftEdge);
    if (!source) return NULL;

    // SimulatorKit's mouse builder emits a multi-touch frame. The single-contact path needs a second payload with indices 1 and 2.
    unsigned char *message = calloc(1, IndigoHeaderSize + 2 * IndigoPayloadSize);
    if (message) {
        memcpy(message, source, IndigoHeaderSize + IndigoPayloadSize);
        const uint32_t payloadSize = IndigoPayloadSize;
        memcpy(message + IndigoSizeOffset, &payloadSize, sizeof(payloadSize));
        message[IndigoTypeOffset] = IndigoSingleTouch;
        unsigned char *secondPayload = message + IndigoHeaderSize + IndigoPayloadSize;
        memcpy(secondPayload, message + IndigoHeaderSize, IndigoPayloadSize);
        const uint32_t contactIndices[] = {1, 2};
        memcpy(secondPayload + IndigoTouchOffset, contactIndices, sizeof(contactIndices));
    }

    free(source);
    return message;
}

static BOOL sendTouch(id<SimHIDClient> client, MakeTouch makeTouch, CGPoint position, NSEventType event) {
    void *message = makeSingleTouch(makeTouch, position, event);
    if (!message) {
        fputs("edge-back: could not build an Indigo digitizer event\n", stderr);
        return NO;
    }

    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    __block NSError *sendError = nil;
    [client sendWithMessage:message
              freeWhenDone:YES
           completionQueue:dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0)
                completion:^(NSError *error) {
                    sendError = error;
                    dispatch_semaphore_signal(done);
                }];
    if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC))) {
        fputs("edge-back: SimulatorKit did not acknowledge the touch\n", stderr);
        return NO;
    }

    if (sendError) NSLog(@"edge-back: %@", sendError);
    return sendError == nil;
}

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 3) return 2;
        NSUUID *udid = [[NSUUID alloc] initWithUUIDString:@(argv[1])];
        if (!udid) {
            fputs("edge-back: expected a simulator UDID\n", stderr);
            return 2;
        }

        NSString *developerDir = @(argv[2]);
        if (!dlopen("/Library/Developer/PrivateFrameworks/CoreSimulator.framework/CoreSimulator", RTLD_NOW)) {
            fprintf(stderr, "edge-back: %s\n", dlerror());
            return 1;
        }
        NSString *kitPath = [developerDir stringByAppendingPathComponent:
            @"Library/PrivateFrameworks/SimulatorKit.framework/SimulatorKit"];
        void *kit = dlopen(kitPath.fileSystemRepresentation, RTLD_NOW);
        if (!kit) {
            fprintf(stderr, "edge-back: %s\n", dlerror());
            return 1;
        }

        MakeTouch makeTouch = dlsym(kit, "IndigoHIDMessageForMouseNSEvent");
        Class<SimServiceContext> contextClass = NSClassFromString(@"SimServiceContext");
        Class clientClass = NSClassFromString(@"SimulatorKit.SimDeviceLegacyHIDClient");
        if (!makeTouch ||
            ![(Class)contextClass respondsToSelector:@selector(sharedServiceContextForDeveloperDir:error:)] ||
            ![clientClass instancesRespondToSelector:@selector(initWithDevice:error:)] ||
            ![clientClass instancesRespondToSelector:@selector(sendWithMessage:freeWhenDone:completionQueue:completion:)]) {
            fputs("edge-back: this Xcode does not expose the SimulatorKit Indigo HID API\n", stderr);
            return 1;
        }

        NSError *error = nil;
        id<SimServiceContext> context = [contextClass sharedServiceContextForDeveloperDir:developerDir error:&error];
        id<SimDeviceSet> devices = [context defaultDeviceSetWithError:&error];
        if (!devices) {
            NSLog(@"edge-back: could not load the simulator device set (%@)", error);
            return 1;
        }

        id<SimDevice> target = nil;
        for (id<SimDevice> device in devices.devices) {
            if ([device.UDID isEqual:udid] && device.state == SimDeviceBooted) {
                target = device;
                break;
            }
        }
        if (!target) {
            NSLog(@"edge-back: simulator %@ is not booted", udid);
            return 1;
        }

        id<SimHIDClient> client = [(id<SimHIDClient>)[clientClass alloc] initWithDevice:target error:&error];
        if (!client) {
            NSLog(@"edge-back: could not connect to simulator %@ (%@)", udid, error);
            return 1;
        }

        const int steps = 24;
        CGPoint position = CGPointMake(0, 0.5);
        BOOL delivered = YES;
        for (int step = 0; step <= steps; step++) {
            position.x = 0.8 * step / steps;
            if (!sendTouch(client, makeTouch, position, NSEventTypeLeftMouseDown)) {
                delivered = NO;
                break;
            }
            [NSThread sleepForTimeInterval:0.015];
        }
        BOOL released = sendTouch(client, makeTouch, position, NSEventTypeLeftMouseUp);
        return delivered && released ? 0 : 1;
    }
}
