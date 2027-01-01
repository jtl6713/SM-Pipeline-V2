const EVENT=Symbol("idea-admission-event");
export function withIdeaAdmissionEventSink(env,sink){
 return typeof env?.[EVENT]==="function"?env:{...env,[EVENT]:sink};
}
export function emitIdeaAdmissionEvent(env,type,idea){
 try{env?.[EVENT]?.(type,idea);}catch{console.warn("IDEA_EVENT_WAKE deferred");}
}
