export const furnishingCatalog=[
  {type:'book',label:'手账本',icon:'book-open',asset:'binder_notebook',omit:'binder_notebook',size:.19},
  {type:'plant',label:'桌面绿植',icon:'sparkles',asset:'potted_plant_04',omit:'potted_plant_04_ground',size:.24},
  {type:'clock',label:'书桌时钟',icon:'clock-3',asset:'alarm_clock_01',size:.11}
];
export const maxFurnishings=6;

export function validateLayout(items){
  if(!Array.isArray(items))return [];
  const layout=[],ids=new Set();
  for(const item of items){
    if(layout.length>=maxFurnishings)break;
    if(!item||typeof item.id!=='string'||!item.id||item.id.length>=100||ids.has(item.id)||
      !furnishingCatalog.some(entry=>entry.type===item.type)||
      ![item.x,item.z,item.rotation,item.scale].every(Number.isFinite))continue;
    const y=item.y??.7815;
    if(![item.x,y,item.z].every(value=>Number.isFinite(value)&&Math.abs(value)<30))continue;
    ids.add(item.id);
    layout.push({id:item.id,type:item.type,x:item.x,y,z:item.z,
      rotation:item.rotation%(2*Math.PI),scale:Math.min(1.45,Math.max(.65,item.scale))});
  }
  return layout;
}
