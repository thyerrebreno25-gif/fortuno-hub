import {expect,it,vi} from "vitest";
import {OptimisticMutationQueue} from "./optimistic-mutations";
const deferred=<T>()=>{let resolve!:(value:T)=>void,reject!:(error:Error)=>void;const promise=new Promise<T>((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
it("shows rapid checks immediately, serializes saves and keeps later clicks visible over older responses",async()=>{
 const first=deferred<{a:boolean;b:boolean}>(),second=deferred<{a:boolean;b:boolean}>(),publish=vi.fn(),saveSecond=vi.fn(()=>second.promise);
 const queue=new OptimisticMutationQueue({a:false,b:false},publish);
 const one=queue.enqueue(value=>({...value,a:true}),()=>first.promise),two=queue.enqueue(value=>({...value,b:true}),saveSecond);
 expect(publish.mock.lastCall?.[0]).toEqual({a:true,b:true});expect(saveSecond).not.toHaveBeenCalled();
 first.resolve({a:true,b:false});await one;expect(publish.mock.lastCall?.[0]).toEqual({a:true,b:true});
 second.resolve({a:true,b:true});await two;expect(queue.pending).toBe(0);expect(publish.mock.lastCall?.[0]).toEqual({a:true,b:true});
});
it("rolls back a failed check without discarding a later edit or stopping the queue",async()=>{
 const first=deferred<{checked:boolean}>(),publish=vi.fn();const queue=new OptimisticMutationQueue({checked:false},publish);
 const failed=queue.enqueue(()=>({checked:true}),()=>first.promise).catch(error=>error);
 const later=queue.enqueue(()=>({checked:false}),async()=>({checked:false}));
 first.reject(Error("Sem conexão"));expect(await failed).toBeInstanceOf(Error);await later;
 expect(publish.mock.lastCall?.[0]).toEqual({checked:false});expect(queue.pending).toBe(0);
});
it("only finishes after pending checks have been confirmed",async()=>{
 const check=deferred<{checked:boolean}>(),finish=vi.fn(async()=>({checked:true}));const queue=new OptimisticMutationQueue({checked:false},()=>{});
 const one=queue.enqueue(()=>({checked:true}),()=>check.promise),two=queue.enqueue(value=>value,finish);
 expect(finish).not.toHaveBeenCalled();check.resolve({checked:true});await one;await two;expect(finish).toHaveBeenCalledOnce();
});
