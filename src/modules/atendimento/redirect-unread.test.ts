import {expect,it} from 'vitest';
import {redirectUnreadQuery} from './redirect-unread';
it('resets only the destination reader in the organization and selected tickets',()=>{const sql=redirectUnreadQuery('org',['one','two'],'destination');expect(sql.values).toEqual(['org','one','two','destination']);expect(sql.strings.join(' ')).toContain('AND "userId"=');expect(sql.strings.join(' ')).not.toContain('ServiceTicket"');});
