module.exports=(S,X,PH)=>{const L=(k,n,o)=>({kind:k,...PH.LOOKS[k][n],...o});const C=(col,o)=>({pcol:col,prough:.7,...o});const B=(cam,o)=>({sky:"Noon",sunAz:235,sunAlt:38,haze:12,fog:4,fogH:1,clouds:35,ground:true,water:false,waterLvl:0,cam:{yaw:0,pitch:10,dist:10,fov:40,tx:0,ty:1,tz:0,...cam},motion:{v:1,fps:30,dur:3,tracks:[]},...o});return B({yaw:24,pitch:9,dist:9.5,ty:1.25,fov:38},{sky:"Night",sunAz:215,sunAlt:34,haze:20,clouds:40,motion:{v:1,fps:24,dur:5.8,tracks:[]},objs:[
S.obj("cube",0,1.2,-1.2,1.2,"Stone",{sx:1.7,sz:.11,sim:L("break","Stone wall",{pieces:80,rough:60,spread:45,chips:500,dust:45,dcol:"#CFC4B4"})}),
S.obj("sphere",.1,1.3,-7.2,.42,"Chrome",{sim:{kind:"solid",dens:7800,push:10,dir:0,lift:8,start:1}}),
S.obj("cube",0,1.2,-2.75,1.2,"Matte",{sx:1.55,sz:1,sim:L("liquid","Water block",{area:8.5,tall:3.2,detail:88,push:6.5,dir:0,start:1.72,seed:2})}),
S.obj("sphere",-3.1,.5,-.2,.34,"Stone",{sim:L("smoke","Campfire",{tall:3.4,wide:2.2,detail:60})}),
S.obj("cylinder",-3.1,.1,-.2,.5,"Stone",{sy:.35}),
S.obj("sphere",3.2,.5,-.4,.34,"Stone",{sim:L("smoke","Campfire",{tall:3.4,wide:2.2,detail:60,seed:7})}),
S.obj("cylinder",3.2,.1,-.4,.5,"Stone",{sy:.35}),
S.obj("cylinder",-2.35,1.9,-1.6,1.9,"Gold",{sx:.03,sz:.03}),
S.obj("mesh",-1.35,3.1,-1.6,1,"Custom",{mesh:PH.sheet(2,1.25,50),...C("#B3161F",{psheen:.6}),sim:L("cloth","Flag",{wind:6})})]});};