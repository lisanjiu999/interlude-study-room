let connection;
function db() {
  if (!connection) connection = new Promise((resolve,reject) => {
    const request = indexedDB.open('interlude-library',1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks',{keyPath:'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(e=>{connection=null;throw e});
  return connection;
}
async function execute(mode, operation) {
  const database = await db();
  return new Promise((resolve,reject)=>{
    const tx = database.transaction('tracks',mode);
    const req = operation(tx.objectStore('tracks'));
    tx.oncomplete = ()=>resolve(req.result);
    tx.onabort = ()=>reject(tx.error ?? new Error('未能保存曲库'));
    tx.onerror = ()=>reject(tx.error);
  });
}
export const listFiles = ()=>execute('readonly',s=>s.getAll());
export const storeFile = record=>execute('readwrite',s=>s.put(record));
export const forgetFile = id=>execute('readwrite',s=>s.delete(id));

