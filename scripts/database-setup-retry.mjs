// A deadlock aborts the transaction. Replay all statements only after rollback.
const retryable=new Set(["40P01","40001","55P03"]);
export async function databaseSetupTransaction(client,work,{attempts=3,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 for(let attempt=1;attempt<=attempts;attempt++){
  try{
   await client.query("BEGIN");
   await work();
   await client.query("COMMIT");
   return;
  }catch(error){
   await client.query("ROLLBACK");
   if(!retryable.has(error?.code)||attempt===attempts)throw error;
   console.warn("Database setup contention; retrying transaction ("+(attempt+1)+"/"+attempts+").");
   await wait(attempt*1000);
  }
 }
}
