import {expect,it} from 'vitest';
import {emailBox,emailBoxFilter,emailBoxOwner} from './email-boxes';
import {mailboxScope} from './mailbox-scope';
const client={payableResponsibleId:'ap',receivableResponsibleId:'ar',operationLeaderId:'leader',generalResponsibleId:'general'};
it('uses each client portfolio owner and prioritizes its supervisor',()=>{expect(emailBoxOwner(client,'ACCOUNTS_PAYABLE')).toBe('ap');expect(emailBoxOwner(client,'ACCOUNTS_RECEIVABLE')).toBe('ar');expect(emailBoxOwner(client,'UNKNOWN')).toBe('leader');expect(emailBoxOwner({...client,payableResponsibleId:null},'ACCOUNTS_PAYABLE')).toBeNull();});
it('keeps ambiguous and legacy unclassified tickets visible under supervision',()=>{expect(emailBox(null)).toBe('SUPERVISION');expect(emailBox('UNKNOWN')).toBe('SUPERVISION');expect(emailBoxFilter('SUPERVISION')).toEqual({routingArea:{in:['GENERAL','UNKNOWN']}});});
it('combines client, area, mailbox permissions and search without dropping a predicate',()=>{const scope=mailboxScope({organizationId:'org',userId:'ar',canManage:false,view:'MINE',clientId:'client',box:'SUPERVISION',search:'boleto'});expect(scope).toMatchObject({organizationId:'org',clientId:'client',assignedToId:'ar',AND:[emailBoxFilter('SUPERVISION')]});expect(scope.OR).toHaveLength(4);});
