// ===== Quincaillerie Fall et Frere Caisse - v3.1 =====
// Fixes: buttons, catalog search suggestions (click to add to cart)
// Based on previous v3 functionality (PWA, splash, beep toggle, ding on checkout)

// ===== DATA =====
let products = JSON.parse(localStorage.getItem('pos_products')||'null') || [];
let cart = [];
let sales = JSON.parse(localStorage.getItem('pos_sales')||'[]') || [];
localStorage.setItem('pos_products', JSON.stringify(products));
localStorage.setItem('pos_sales', JSON.stringify(sales));

let beepEnabled = (localStorage.getItem('pos_beep') || '1') === '1';
let lastScannedCode = '';
let videoStream = null;
let detector = null;
let scanning = false;
let lastScanTime = 0;

// utilities
function uid(prefix='P'){ return prefix + Math.floor(Math.random()*900000 + 100000); }
function fmt(n){ return Number(n).toLocaleString(); }

// ===== RENDER HELPERS =====
function renderProducts(){
  const tbody = document.getElementById('productList');
  tbody.innerHTML = '';
  products.forEach((p,i)=>{
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${p.name}</td>
      <td>${p.barcode||''}</td>
      <td>${fmt(p.price)} XOF</td>
      <td ${p.stock<=5 ? 'class="red-stock"': ''}>${p.stock}</td>
      <td>${p.unitType}</td>
      <td><button class="btn" onclick="editProduct('${p.id}')">Modifier</button>
          <button class="btn danger" onclick="deleteProduct('${p.id}')">Supprimer</button></td>`;
    tbody.appendChild(tr);
  });
  updateTotalSold();
}

function renderCart(){
  const tbody = document.getElementById('cartList'); tbody.innerHTML='';
  let total = 0;
  cart.forEach((c,i)=>{
    const lineTotal = c.qty * c.price;
    total += lineTotal;
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${c.name} ${c.unitType!=='unit' ? ' ('+c.qty+' '+(c.unitType==='meter'?'m':'kg')+')':''}</td>
      <td><input type="number" step="0.001" value="${c.qty}" onchange="changeQty(${i},this.value)" style="width:90px"/></td>
      <td>${fmt(lineTotal)} XOF</td>
      <td><button class="btn danger" onclick="removeCart(${i})">x</button></td>`;
    tbody.appendChild(tr);
  });
  document.getElementById('totalPrice').innerText = fmt(total);
}

function renderSales(filteredSales){
  const list = filteredSales || sales;
  const div = document.getElementById('salesList'); div.innerHTML='';
  list.forEach(s=>{
    const date = new Date(s.date);
    const el = document.createElement('div'); el.style.padding='8px'; el.style.borderBottom='1px solid #263040';
    el.innerHTML = `<div><strong>${s.id}</strong> — ${date.toLocaleString()} — Total: ${fmt(s.total)} XOF — ${s.method}</div>
      <div style="margin-top:6px;">${!s.cancelled ? `<button class="btn" onclick="printReceipt('${s.id}')">Imprimer</button> <button class="btn danger" onclick="cancelSale('${s.id}')">Annuler</button>` : `<span class="red-stock">Annulée</span>`}</div>`;
    div.appendChild(el);
  });
  updateTotalSold();
}

function updateTotalSold(){
  const total = sales.filter(s=>!s.cancelled).reduce((a,b)=>a+(b.total||0),0);
  document.getElementById('totalSold').innerText = fmt(total);
}

// ===== PRODUCTS =====
function addOrUpdateProductScan(){
  const barcode = document.getElementById('stockBarcodeScan').value.trim();
  const name = document.getElementById('stockName').value.trim();
  const price = parseFloat(document.getElementById('stockPrice')?.value||'0');
  const qty = parseFloat(document.getElementById('stockQty')?.value||'0');
  const unitType = document.getElementById('unitType').value || 'unit';
  if(!barcode || qty<=0){ showAddMsg('Code barre et quantité requis', true); return; }
  let product = products.find(p=>p.barcode===barcode);
  if(product){
    product.stock = (product.stock||0) + qty;
    if(price>0) product.price = price;
    showAddMsg('🔄 Stock mis à jour', false);
  } else {
    if(!name || price<=0){ showAddMsg('Nom et prix requis pour nouveau produit', true); return; }
    product = { id: uid('P'), name, barcode, price, stock: qty, unitType };
    products.push(product);
    showAddMsg('✅ Produit ajouté', false);
  }
  localStorage.setItem('pos_products', JSON.stringify(products));
  renderProducts();
  clearAddForm();
}

function showAddMsg(msg, isError){
  const el = document.getElementById('addMsg');
  el.innerText = msg;
  el.style.color = isError ? 'var(--danger)' : 'var(--success)';
  setTimeout(()=>{ el.innerText=''; }, 2200);
}

function clearAddForm(){
  document.getElementById('stockBarcodeScan').value='';
  document.getElementById('stockName').value='';
  if(document.getElementById('stockPrice')) document.getElementById('stockPrice').value='';
  if(document.getElementById('stockQty')) document.getElementById('stockQty').value='';
}

// edit & delete
function editProduct(id){
  const p = products.find(x=>x.id===id); if(!p) return;
  const newName = prompt('Nom produit', p.name); if(!newName) return;
  const newPrice = prompt('Prix (XOF)', p.price); if(newPrice===null) return;
  const newStock = prompt('Stock', p.stock); if(newStock===null) return;
  p.name = newName; p.price = parseFloat(newPrice)||p.price; p.stock = parseFloat(newStock)||p.stock;
  localStorage.setItem('pos_products', JSON.stringify(products));
  renderProducts();
}

function deleteProduct(id){
  const p = products.find(x=>x.id===id); if(!p) return;
  if(!confirm(`Supprimer ${p.name} ?`)) return;
  products = products.filter(x=>x.id!==id);
  cart = cart.filter(c=>c.id!==id);
  localStorage.setItem('pos_products', JSON.stringify(products));
  renderProducts(); renderCart();
}

// ===== SEARCH & CART =====
function searchProduct(q){
  const resDiv = document.getElementById('searchResults'); resDiv.innerHTML='';
  if(!q) return;
  const val = q.toLowerCase();
  const results = products.filter(p=>p.name.toLowerCase().includes(val) || (p.barcode||'').startsWith(q));
  results.forEach(p=>{
    const d = document.createElement('div'); d.style.padding='6px'; d.style.cursor='pointer';
    d.innerText = `${p.name} (${p.barcode||''}) - ${fmt(p.price)} XOF - ${p.unitType}`;
    d.onclick = ()=>{ openAddToCartModal(p.id); resDiv.innerHTML=''; document.getElementById('productSearch').value=''; };
    resDiv.appendChild(d);
  });
}

// catalogue search suggestions (shows all matching results)
function catalogSearch(q){
  const resDiv = document.getElementById('catalogResults'); resDiv.innerHTML='';
  if(!q) return;
  const val = q.toLowerCase();
  const results = products.filter(p=>p.name.toLowerCase().includes(val) || (p.barcode||'').startsWith(q));
  if(results.length===0){ resDiv.innerHTML = '<div class="muted">Aucun produit correspondant</div>'; return; }
  results.forEach(p=>{
    const d = document.createElement('div'); d.className='result-item';
    d.innerText = `${p.name} (${p.barcode||''}) — ${fmt(p.price)} XOF`;
    d.onclick = ()=>{ addProductToCartById(p.id); resDiv.innerHTML=''; document.getElementById('catalogSearch').value=''; };
    resDiv.appendChild(d);
  });
}

function addProductToCartById(productId){
  const p = products.find(x=>x.id===productId); if(!p) return;
  if(p.stock !== undefined && p.stock <= 0){ alert('Stock épuisé pour ' + p.name); return; }
  const existing = cart.find(c=>c.id===p.id);
  if(existing){ existing.qty = parseFloat((existing.qty + 1).toFixed(3)); }
  else { cart.push({ id:p.id, name:p.name, price:p.price, qty:1, unitType:p.unitType }); }
  renderCart();
}

// reuse openAddToCartModal for manual qty
function openAddToCartModal(productId){ const p = products.find(x=>x.id===productId); if(!p) return; let qtyLabel='Quantité'; if(p.unitType==='meter') qtyLabel='Longueur (m) - ex: 1.5'; if(p.unitType==='kg') qtyLabel='Poids (kg) - ex: 0.5'; const qtyStr = prompt(`${p.name}\n${qtyLabel}\nPrix unitaire: ${fmt(p.price)} XOF`, '1'); if(qtyStr===null) return; const qty = parseFloat(qtyStr.replace(',', '.')) || 0; if(qty<=0) return alert('Quantité invalide'); if(p.stock !== undefined && qty > p.stock){ if(!confirm(`Stock insuffisant (${p.stock}). Vendre quand même ${qty}?`)) return; } const exist = cart.find(c=>c.id===p.id && c.price===p.price); if(exist) exist.qty = parseFloat((exist.qty + qty).toFixed(3)); else cart.push({ id:p.id, name:p.name, price:p.price, qty, unitType: p.unitType }); renderCart(); }

function changeQty(i,v){ const q=parseFloat(String(v).replace(',','.'))||0; if(q<=0){ removeCart(i); return; } cart[i].qty=q; renderCart(); }
function removeCart(i){ cart.splice(i,1); renderCart(); }

// ===== CHECKOUT =====
function checkout(method){
  if(cart.length===0) return alert('Panier vide');
  const now = new Date();
  const sale = { id:'S'+now.getTime(), date:now.toISOString(), items:cart.map(c=>({id:c.id,name:c.name,qty:c.qty,price:c.price,unitType:c.unitType})), total: cart.reduce((s,i)=>s+i.qty*i.price,0), method, cancelled:false };
  sale.items.forEach(it=>{ const p = products.find(x=>x.id===it.id); if(p) p.stock = Math.max(0,(p.stock||0)-it.qty); if(p && p.stock<=5) alert(`Stock faible: ${p.name} (${p.stock})`); });
  sales.unshift(sale);
  localStorage.setItem('pos_sales', JSON.stringify(sales));
  localStorage.setItem('pos_products', JSON.stringify(products));
  cart = []; renderCart(); renderProducts(); renderSales();
  document.getElementById('printBtn').disabled = false;
  playDing();
}

function playDing(){ try{ const ctx = new (window.AudioContext || window.webkitAudioContext)(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = 'sine'; o.frequency.value = 880; g.gain.value = 0.06; o.connect(g); g.connect(ctx.destination); o.start(0); setTimeout(()=>{ o.stop(); ctx.close(); }, 120); }catch(e){} }

function cancelSale(saleId){ const s = sales.find(x=>x.id===saleId); if(!s) return; const reason = prompt('Raison du remboursement:'); if(!reason) return; s.cancelled = true; s.cancelReason = reason; s.items.forEach(it=>{ const p = products.find(x=>x.id===it.id); if(p) p.stock = (p.stock||0) + it.qty; }); localStorage.setItem('pos_sales', JSON.stringify(sales)); localStorage.setItem('pos_products', JSON.stringify(products)); renderProducts(); renderSales(); }

// ===== RECEIPT (48mm) =====
function printReceipt(saleId){ const sale = sales.find(s=>s.id===saleId); if(!sale) return alert('Vente introuvable'); const date = new Date(sale.date); let html = `<div style="font-family:monospace; font-size:12px; width:180px; padding:6px;"><div style="text-align:center; font-weight:700;">QUINCAILLERIE FALL ET FRÈRE</div><div style="text-align:center">Birkelane - Route Nationale (en face de la pharmacie)</div><div style="text-align:center">Tél: 786813237 / 763863444</div><hr/><div>Date: ${date.toLocaleString()}</div><div>ID: ${sale.id} — Méthode: ${sale.method}</div><hr/><table style="width:100%; border-collapse:collapse; font-size:12px;">`; sale.items.forEach(it=>{ html += `<tr><td style="width:60%">${it.name}</td><td style="text-align:right">${it.qty}</td><td style="text-align:right">${Number(it.qty*it.price).toLocaleString()} XOF</td></tr>`; }); html += `</table><hr/><div style="text-align:right; font-weight:700">Total: ${Number(sale.total).toLocaleString()} XOF</div>`; if(sale.cancelled) html += `<div style="color:red">Annulée: ${sale.cancelReason}</div>`; html += `<div style="text-align:center; margin-top:8px;">Merci de votre visite</div></div>`; const w = window.open('','','width=240,height=600'); w.document.write(html); w.document.close(); w.focus(); w.print(); }

function printLastReceipt(){ if(sales.length===0) return alert('Aucune vente à imprimer'); printReceipt(sales[0].id); }

function downloadSalesCSV(){ if(sales.length===0) return alert('Aucune vente'); const rows=[['saleId','date','itemId','itemName','qty','price','total','method','cancelled','cancelReason']]; sales.forEach(s=> s.items.forEach(it=> rows.push([s.id,s.date,it.id,it.name,it.qty,it.price,s.total,s.method,s.cancelled||'',s.cancelReason||'']))); const csv = rows.map(r=> r.map(c=>'\"'+String(c).replace(/"/g,'\"\"')+'\"').join(',')).join('\n'); const blob=new Blob([csv],{type:'text/csv'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='ventes.csv'; a.click(); URL.revokeObjectURL(url); }

// ===== CAMERA SCANNER =====
async function startCamera(){
  if(scanning) return;
  scanning = true;
  document.getElementById('scannerStatus').innerText = '⏳ Scanner en cours...';
  try{
    videoStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }});
    const video = document.getElementById('video');
    video.srcObject = videoStream;
    await video.play();
    document.getElementById('scannerStatus').innerText = 'Statut: en cours';
    if('BarcodeDetector' in window){
      const formats = await BarcodeDetector.getSupportedFormats();
      detector = new BarcodeDetector({formats});
      scanLoop();
    } else {
      document.getElementById('scannerStatus').innerText = 'BarcodeDetector non supporté. Utilisez un lecteur USB ou navigateur moderne.';
    }
  }catch(e){
    alert('Impossible d\\'accéder à la caméra: '+e.message);
    document.getElementById('scannerStatus').innerText = 'Statut: erreur';
    scanning = false;
  }
}

function stopCamera(){
  scanning = false;
  document.getElementById('scannerStatus').innerText = 'Statut: inactif';
  if(videoStream){ videoStream.getTracks().forEach(t=>t.stop()); videoStream = null; }
  const video = document.getElementById('video'); if(video){ video.pause(); video.srcObject = null; }
}

async function scanLoop(){
  if(!scanning || !detector) return;
  try{
    const video = document.getElementById('video');
    const barcodes = await detector.detect(video);
    if(barcodes && barcodes.length>0){
      const now = Date.now();
      if(now - lastScanTime > 500){
        lastScanTime = now;
        const code = barcodes[0].rawValue || barcodes[0].rawData || String(barcodes[0]);
        handleScannedCode(code);
      }
    }
  }catch(e){
    console.warn('scan error',e);
  }
  if(scanning) requestAnimationFrame(scanLoop);
}

function handleScannedCode(code){
  lastScannedCode = code;
  document.getElementById('lastCode').innerText = code;
  const product = products.find(p=>p.barcode===code);
  if(product){
    if(product.stock !== undefined && product.stock <= 0){ alert('Stock épuisé pour ' + product.name); playBeep(true); return; }
    const existing = cart.find(c=>c.id===product.id);
    if(existing){ existing.qty = parseFloat((existing.qty + 1).toFixed(3)); } else { cart.push({ id: product.id, name: product.name, price: product.price, qty: 1, unitType: product.unitType }); }
    renderCart();
    playBeep(false);
  } else {
    document.getElementById('stockBarcodeScan').value = code;
    document.getElementById('stockName').value = '';
    if(document.getElementById('stockPrice')) document.getElementById('stockPrice').value='';
    if(document.getElementById('stockQty')) document.getElementById('stockQty').value='';
    document.getElementById('unitType').value = 'unit';
    alert('Code non trouvé. Remplissez les détails et cliquez sur "Ajouter / Renouveler".');
    playBeep(false);
  }
}

function playBeep(error=false){
  if((localStorage.getItem('pos_beep')||'1') === '0') return;
  try{
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.value = error ? 400 : 800;
    g.gain.value = error ? 0.06 : 0.035;
    o.connect(g); g.connect(ctx.destination);
    o.start(0);
    setTimeout(()=>{ o.stop(); ctx.close(); }, error ? 200 : 60);
  }catch(e){}
}

function toggleBeep(){ const b = (localStorage.getItem('pos_beep')||'1') === '1'; localStorage.setItem('pos_beep', b ? '0' : '1'); document.getElementById('beepToggle').innerText = b ? '🔇 Bip' : '🔊 Bip'; }

// filter sales functions same as before
function filterSales(){ const sd = document.getElementById('startDate').value; const st = document.getElementById('startTime').value || '00:00'; const ed = document.getElementById('endDate').value; const et = document.getElementById('endTime').value || '23:59'; if(!sd || !ed){ return alert('Veuillez sélectionner date de début et date de fin'); } const start = new Date(sd + 'T' + st); const end = new Date(ed + 'T' + et); if(start > end) return alert('La date de début doit être antérieure à la date de fin'); const filtered = sales.filter(s=>{ const d = new Date(s.date); return d >= start && d <= end; }); const total = filtered.filter(s=>!s.cancelled).reduce((a,b)=>a+(b.total||0),0); document.getElementById('periodTotal').innerText = 'Total ventes sur la période : ' + fmt(total) + ' XOF'; renderSales(filtered); }
function resetFilter(){ document.getElementById('startDate').value = ''; document.getElementById('endDate').value = ''; document.getElementById('startTime').value = '00:00'; document.getElementById('endTime').value = '23:59'; document.getElementById('periodTotal').innerText = 'Total ventes sur la période : 0 XOF'; renderSales(); }
function initUI(){ const bt = document.getElementById('beepToggle'); const b = (localStorage.getItem('pos_beep')||'1') === '1'; document.getElementById('beepToggle').innerText = b ? '🔊 Bip' : '🔇 Bip'; }
renderProducts(); renderCart(); renderSales(); initUI(); 
