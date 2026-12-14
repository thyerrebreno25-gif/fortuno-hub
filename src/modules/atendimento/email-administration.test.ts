import {expect,it} from "vitest";
import {canUseEmailAdministration} from "./email-administration";
it.each(["OPERATOR","CLIENT","UNKNOWN"])("never opens administrative email controls for %s",role=>{
 expect(canUseEmailAdministration(role,{canView:true})).toBe(false);
});
it.each(["MASTER","ADMIN","MANAGER"])("allows %s with email module access",role=>{
 expect(canUseEmailAdministration(role,{canView:true})).toBe(true);expect(canUseEmailAdministration(role,{canView:false})).toBe(false);
});
