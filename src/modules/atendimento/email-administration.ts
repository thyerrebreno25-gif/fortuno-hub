/** Administrative email controls are never delegated to operator/client profiles. */
export function canUseEmailAdministration(role:string,permission:{canView:boolean}){
 return permission.canView&&["MASTER","ADMIN","MANAGER"].includes(role);
}
