/* Godot owns the window and frame loop. Each MatchRules instance owns one
 * isolated ECMAScript context containing the same local game rules as the web build. */
#include "gdextension_interface.h"
#include "quickjs.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>

typedef union { uint64_t align; unsigned char bytes[32]; } Storage;
typedef struct { JSRuntime *rt; JSContext *ctx; } Match;
typedef struct { char *data; size_t size; } Utf8;

static GDExtensionClassLibraryPtr library;
static GDExtensionInterfaceClassdbConstructObject construct_object;
static GDExtensionInterfaceObjectSetInstance set_instance;
static GDExtensionInterfaceClassdbRegisterExtensionClass2 register_class;
static GDExtensionInterfaceClassdbRegisterExtensionClassMethod register_method;
static GDExtensionInterfaceClassdbUnregisterExtensionClass unregister_class;
static GDExtensionInterfaceVariantGetType variant_type;
static GDExtensionInterfaceStringToUtf8Chars string_read;
static GDExtensionInterfaceStringNewWithUtf8CharsAndLen string_write;
static GDExtensionInterfaceStringNameNewWithUtf8Chars name_write;
static GDExtensionInterfacePrintError print_error;
static GDExtensionPtrDestructor delete_name, delete_string;
static GDExtensionVariantFromTypeConstructorFunc make_variant;
static GDExtensionTypeFromVariantConstructorFunc read_variant;
static Storage class_name, parent_name, empty_name, empty_string;

static Utf8 read_utf8(GDExtensionConstStringPtr s) {
    size_t size = (size_t)string_read(s, NULL, 0);
    char *data = malloc(size + 1);
    if (data) {
        string_read(s, data, (GDExtensionInt)size);
        data[size] = 0;
    }
    return (Utf8){ data, size };
}

static void report_exception(JSContext *ctx, Storage *out) {
    JSValue e = JS_GetException(ctx);
    const char *message = JS_ToCString(ctx, e);
    JSValue stack_value = JS_IsObject(e) ? JS_GetPropertyStr(ctx, e, "stack") : JS_UNDEFINED;
    const char *stack = JS_IsString(stack_value) ? JS_ToCString(ctx, stack_value) : NULL;
    const char *summary = message ? message : "Script error";
    size_t n = strlen(summary) + (stack ? strlen(stack) : 0) + 5;
    char *full = malloc(n);
    if (full) snprintf(full, n, "! %s\n%s", summary, stack ? stack : "");
    const char *result = full ? full : summary;
    print_error(result, "MatchRules", "native/bridge.c", __LINE__, 0);
    string_write(out, result, (GDExtensionInt)strlen(result));
    free(full);
    if (stack) JS_FreeCString(ctx, stack);
    if (message) JS_FreeCString(ctx, message);
    JS_FreeValue(ctx, stack_value);
    JS_FreeValue(ctx, e);
}

static void execute(Match *match, intptr_t method, GDExtensionConstStringPtr first,
                    GDExtensionConstStringPtr second, Storage *out) {
    Utf8 a = read_utf8(first), b = read_utf8(second);
    if (!a.data || !b.data) {
        string_write(out, "! Insufficient memory", 21);
        free(a.data); free(b.data);
        return;
    }
    JSContext *ctx = match->ctx;
    JSValue value;
    if (method == 0) {
        value = JS_Eval(ctx, a.data, a.size, b.data, JS_EVAL_TYPE_GLOBAL);
        if (JS_IsException(value)) report_exception(ctx, out);
        else string_write(out, "", 0);
    } else {
        JSValue payload = JS_ParseJSON(ctx, b.data, b.size, "engine-input");
        value = JS_EXCEPTION;
        if (!JS_IsException(payload)) {
            JSValue global = JS_GetGlobalObject(ctx);
            JSValue game = JS_GetPropertyStr(ctx, global, "ShiftGame");
            JSAtom member = JS_NewAtomLen(ctx, a.data, a.size);
            value = JS_Invoke(ctx, game, member, 1, &payload);
            JS_FreeAtom(ctx, member);
            JS_FreeValue(ctx, game);
            JS_FreeValue(ctx, global);
        }
        JS_FreeValue(ctx, payload);
        if (JS_IsException(value)) {
            report_exception(ctx, out);
        } else {
            JSValue serialized = JS_JSONStringify(ctx, value, JS_UNDEFINED, JS_UNDEFINED);
            if (JS_IsException(serialized)) report_exception(ctx, out);
            else if (JS_IsUndefined(serialized)) string_write(out, "null", 4);
            else {
                size_t length = 0;
                const char *json = JS_ToCStringLen(ctx, &length, serialized);
                if (!json) report_exception(ctx, out);
                else { string_write(out, json, (GDExtensionInt)length); JS_FreeCString(ctx, json); }
            }
            JS_FreeValue(ctx, serialized);
        }
    }
    JS_FreeValue(ctx, value);
    free(a.data); free(b.data);
}

static GDExtensionObjectPtr create_match(void *unused) {
    (void)unused;
    Match *m = calloc(1, sizeof(*m));
    if (!m) return NULL;
    m->rt = JS_NewRuntime();
    if (!m->rt) { free(m); return NULL; }
    JS_SetMaxStackSize(m->rt, 2 * 1024 * 1024);
    m->ctx = JS_NewContext(m->rt);
    if (!m->ctx) { JS_FreeRuntime(m->rt); free(m); return NULL; }
    GDExtensionObjectPtr object = construct_object(&parent_name);
    set_instance(object, &class_name, m);
    return object;
}

static void free_match(void *unused, GDExtensionClassInstancePtr instance) {
    (void)unused;
    Match *m = instance;
    JS_FreeContext(m->ctx);
    JS_FreeRuntime(m->rt);
    free(m);
}

static void call(void *method, GDExtensionClassInstancePtr instance,
                 const GDExtensionConstVariantPtr *args, GDExtensionInt argc,
                 GDExtensionVariantPtr ret, GDExtensionCallError *error) {
    error->error = GDEXTENSION_CALL_OK;
    if (argc != 2) {
        error->error = argc < 2 ? GDEXTENSION_CALL_ERROR_TOO_FEW_ARGUMENTS : GDEXTENSION_CALL_ERROR_TOO_MANY_ARGUMENTS;
        error->expected = 2;
        return;
    }
    Storage text[2], result;
    for (int i = 0; i < 2; ++i) {
        if (variant_type(args[i]) != GDEXTENSION_VARIANT_TYPE_STRING) {
            error->error = GDEXTENSION_CALL_ERROR_INVALID_ARGUMENT;
            error->argument = i; error->expected = GDEXTENSION_VARIANT_TYPE_STRING;
            return;
        }
    }
    read_variant(&text[0], (GDExtensionVariantPtr)args[0]);
    read_variant(&text[1], (GDExtensionVariantPtr)args[1]);
    execute(instance, (intptr_t)method, &text[0], &text[1], &result);
    make_variant(ret, &result);
    delete_string(&result); delete_string(&text[0]); delete_string(&text[1]);
}

static void ptrcall(void *method, GDExtensionClassInstancePtr instance,
                    const GDExtensionConstTypePtr *args, GDExtensionTypePtr ret) {
    delete_string(ret);
    execute(instance, (intptr_t)method, args[0], args[1], ret);
}

static void bind_method(intptr_t id, const char *name, const char *first, const char *second) {
    Storage names[3];
    name_write(&names[0], name); name_write(&names[1], first); name_write(&names[2], second);
    GDExtensionPropertyInfo result = {0}, params[2];
    result.type = GDEXTENSION_VARIANT_TYPE_STRING;
    result.name = &empty_name; result.class_name = &empty_name; result.hint_string = &empty_string; result.usage = 6;
    params[0] = result; params[1] = result; params[0].name = &names[1]; params[1].name = &names[2];
    GDExtensionClassMethodArgumentMetadata kinds[2] = {0, 0};
    GDExtensionClassMethodInfo info = {0};
    info.name = &names[0]; info.method_userdata = (void *)id; info.call_func = call; info.ptrcall_func = ptrcall;
    info.method_flags = GDEXTENSION_METHOD_FLAG_NORMAL;
    info.has_return_value = 1; info.return_value_info = &result;
    info.argument_count = 2; info.arguments_info = params; info.arguments_metadata = kinds;
    register_method(library, &class_name, &info);
    for (int i = 0; i < 3; i++) delete_name(&names[i]);
}

static void initialize(void *unused, GDExtensionInitializationLevel level) {
    (void)unused;
    if (level != GDEXTENSION_INITIALIZATION_SCENE) return;
    name_write(&class_name, "MatchRules"); name_write(&parent_name, "RefCounted");
    name_write(&empty_name, ""); string_write(&empty_string, "", 0);
    GDExtensionClassCreationInfo2 info = {0};
    info.is_exposed = 1; info.create_instance_func = create_match; info.free_instance_func = free_match;
    register_class(library, &class_name, &parent_name, &info);
    bind_method(0, "load_script", "source", "file");
    bind_method(1, "call_json", "method", "arguments_json");
}

static void deinitialize(void *unused, GDExtensionInitializationLevel level) {
    (void)unused;
    if (level != GDEXTENSION_INITIALIZATION_SCENE) return;
    unregister_class(library, &class_name);
    delete_string(&empty_string); delete_name(&empty_name); delete_name(&parent_name); delete_name(&class_name);
}

#ifdef _WIN32
__declspec(dllexport)
#else
__attribute__((visibility("default")))
#endif
GDExtensionBool shift_library_init(GDExtensionInterfaceGetProcAddress get,
                                    GDExtensionClassLibraryPtr lib, GDExtensionInitialization *init) {
    library = lib;
#define LOAD(variable, type, key) do { variable = (type)get(key); if (!variable) return 0; } while (0)
    LOAD(construct_object, GDExtensionInterfaceClassdbConstructObject, "classdb_construct_object");
    LOAD(set_instance, GDExtensionInterfaceObjectSetInstance, "object_set_instance");
    LOAD(register_class, GDExtensionInterfaceClassdbRegisterExtensionClass2, "classdb_register_extension_class2");
    LOAD(register_method, GDExtensionInterfaceClassdbRegisterExtensionClassMethod, "classdb_register_extension_class_method");
    LOAD(unregister_class, GDExtensionInterfaceClassdbUnregisterExtensionClass, "classdb_unregister_extension_class");
    LOAD(variant_type, GDExtensionInterfaceVariantGetType, "variant_get_type");
    LOAD(string_read, GDExtensionInterfaceStringToUtf8Chars, "string_to_utf8_chars");
    LOAD(string_write, GDExtensionInterfaceStringNewWithUtf8CharsAndLen, "string_new_with_utf8_chars_and_len");
    LOAD(name_write, GDExtensionInterfaceStringNameNewWithUtf8Chars, "string_name_new_with_utf8_chars");
    LOAD(print_error, GDExtensionInterfacePrintError, "print_error");
    GDExtensionInterfaceVariantGetPtrDestructor destructor;
    GDExtensionInterfaceGetVariantFromTypeConstructor from;
    GDExtensionInterfaceGetVariantToTypeConstructor to;
    LOAD(destructor, GDExtensionInterfaceVariantGetPtrDestructor, "variant_get_ptr_destructor");
    LOAD(from, GDExtensionInterfaceGetVariantFromTypeConstructor, "get_variant_from_type_constructor");
    LOAD(to, GDExtensionInterfaceGetVariantToTypeConstructor, "get_variant_to_type_constructor");
    delete_name = destructor(GDEXTENSION_VARIANT_TYPE_STRING_NAME);
    delete_string = destructor(GDEXTENSION_VARIANT_TYPE_STRING);
    make_variant = from(GDEXTENSION_VARIANT_TYPE_STRING);
    read_variant = to(GDEXTENSION_VARIANT_TYPE_STRING);
    init->minimum_initialization_level = GDEXTENSION_INITIALIZATION_SCENE;
    init->initialize = initialize; init->deinitialize = deinitialize; init->userdata = NULL;
    return 1;
}

