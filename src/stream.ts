import {useMemo,useInsertionEffect,type RefObject} from 'react';
import {createStreamBinding,createTemplateStream,type StreamOptions,type StreamController,type TemplateController} from '@adsq/chat-maker-core/stream';
export type * from '@adsq/chat-maker-core/stream';
export {connectChatHistory} from '@adsq/chat-maker-core/stream';

/** Acquire the lifetime before descendant layout effects bind fields. No refs
 * are read or DOM created by setup itself, including React strict rerenders. */
function useScope(ref:RefObject<HTMLElement|null>|undefined,{mode,workerUrl,batchMs,maxBatchCost,highlightMs,additionalFields}:StreamOptions){
  const url=workerUrl?.toString();
  const scope=useMemo(()=>{
    const opts={mode,workerUrl:url,batchMs,maxBatchCost,highlightMs,additionalFields};
    const create=()=>ref?createStreamBinding(()=>ref.current,opts):createTemplateStream(opts);
    let binding:StreamController|TemplateController|undefined=create(),closed=false;
    const controller:StreamController={
      async start(request,onComplete){
        if(!binding||closed)throw Error('Disposed stream');
        return binding.start(request,onComplete);
      },
      cancel(){binding?.cancel();},
      dispose(){closed=true;binding?.dispose();binding=undefined;}
    };
    const template:TemplateController={...controller,bind(spec){
      if(!binding||closed||!('bind' in binding))throw Error('Disposed stream');
      return binding.bind(spec);
    }};
    return {controller,template,mount(){
      if(!closed)binding??=create();
      return ()=>{binding?.dispose();binding=undefined;};
    }};
  },[ref,mode,url,batchMs,maxBatchCost,highlightMs,additionalFields]);
  useInsertionEffect(scope.mount,[scope]);
  return scope;
}
export function useChatStream(ref:RefObject<HTMLElement|null>,options:StreamOptions):StreamController{
  return useScope(ref,options).controller;
}
export function useTemplateStream(options:StreamOptions):TemplateController{
  return useScope(undefined,options).template;
}
