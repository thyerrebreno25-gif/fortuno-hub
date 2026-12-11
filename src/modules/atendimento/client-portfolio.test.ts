import {expect,it} from 'vitest';
import {isMyEmailClient,portfolioClientWhere,toggleEmailClient} from './client-portfolio';
import {mailboxScope} from './mailbox-scope';
it('includes financial and supervisory client ownership, never an unrelated user',()=>{for(const field of ['operationLeaderId','payableResponsibleId','receivableResponsibleId','generalResponsibleId'])expect(isMyEmailClient({id:'c',name:'C',[field]:'me'},'me')).toBe(true);expect(isMyEmailClient({id:'c',name:'C',payableResponsibleId:'other'},'me')).toBe(false);});
it('second click deselects while choosing a different client selects it',()=>{expect(toggleEmailClient('a','a')).toBeNull();expect(toggleEmailClient('a','b')).toBe('b');expect(toggleEmailClient(null,'a')).toBe('a');});
it('combines portfolio, client, area and subject search on the server',()=>{const scope=mailboxScope({organizationId:'org',userId:'me',canManage:true,view:'GENERAL',clientId:'c',portfolio:'MINE',box:'ACCOUNTS_RECEIVABLE',search:'invoice'});expect(scope.AND).toEqual([{routingArea:'ACCOUNTS_RECEIVABLE',status:{not:'RESOLVED'}},{client:portfolioClientWhere('me')}]);expect(scope.clientId).toBe('c');expect(scope.OR).toHaveLength(4);});
