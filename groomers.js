// 雪上車の諸元。メーカーのカタログ、データシート、取扱説明書から書き写した値。
// 資料に書かれていない項目は入れていない。画面には「記載がない項目」としてまとめて出る。
// ht wt bare ow gw pl sp は [ウインチなし, ウインチ付き（W）] の順で、片方しかなければもう片方は記載がない。長さは mm、重さは kg。
// mk:メーカー pb ピステンブーリー、oh 大原 n:機種 s:一覧に出す説明 pic:絵の名前 w:1 ならウインチ付きもある
// eng:エンジン kw,ps:最高出力 tq:最大トルク len:全長（ブレードとティラー付き） body:車体の幅（履帯なし） trk:全幅（履帯の外側）
// bl:ブレードの幅 [開いて, たたんで] til:ティラーの幅 [標準, 横のフラップを開いて] ht:全高 clr:最低地上高 plat:荷台
// wt:車両重量（履帯付き） bare:車両重量（履帯なし） ow:作業時の重量（履帯、ブレード、ティラー付き） gw:最大総重量 pl:荷台の積載量
// sp:最高速度 wsp:ウインチ作業時の最高速度 tank:燃料タンク fc:1時間の燃料（L）の下限 ad:AdBlue win:ウインチ src:出典 x:公式ではない情報
{
const P='https://www.pistenbully.com/_Resources/Persistent/',R='11 mm × 1,050 m（使えるのは 1,000 m）';
const OM460='メルセデス・ベンツ OM 460 LA（6気筒 12.8 L）',X12='カミンズ X12（6気筒 11.8 L）',QSL='カミンズ QSL9（6気筒 8.9 L）';
const used=['中古車カタログ（英語）',P+'0/0/e/2/00e277ec3000a30416024fb77bb1a40c3e9d8117/Used_PistenBully_EN.pdf'],usedD=['中古車カタログ 2011年（ドイツ語）',P+'6/a/8/4/6a84916c63ae9d5e93da0946eb6f96c1462c2de9/Gebrauchte_PistenBully_DT%20%286%29.pdf'];
window.GROOMERS=[
{id:'pb300',mk:'pb',n:'300',s:'1995〜2007年　330馬力',pic:'pb300',w:1,
 eng:'メルセデス・ベンツ OM 926 LA（6気筒 7.2 L）。2000年までの車両はデトロイトディーゼル シリーズ40（8.7 L）',kw:240,ps:330,tq:'1,300 Nm（1,200〜1,600 rpm）。デトロイトは 1,424 Nm（1,300 rpm）',
 body:2500,trk:4160,til:[5400],plat:[2300,1920],wt:[6700,8200],gw:[10200,11000],pl:[1650,2150],sp:[21,19],wsp:17,tank:190,fc:16,win:{f:'30 kN。2002年からは 40 kN',r:R,b:105,m:'1,500 kg。40 kN は 1,700 kg'},
 src:[used,usedD,['取扱説明書 300カンダハー（英語、販売店のサイト）','https://telemet.com/_manuals/Pistenbully/PB300-Kandahar/300-12471_en.pdf']]},
{id:'pb300p',mk:'pb',n:'300 ポーラ',s:'2002年から　430〜455馬力',pic:'pb300',w:1,
 eng:'2006年から メルセデス・ベンツ OM 460 LA（6気筒 12.8 L）。2005年までの車両は OM 457 LA（12.0 L）',kw:335,ps:455,kn:'2005年までの車両は 315 kW（430馬力）',tq:'2,000 Nm',
 trk:4260,bl:[4600],til:[5500],plat:[2230,1920],wt:[7300,9000],gw:[11000,11000],pl:[2500,2500],sp:[23,19],wsp:17,tank:210,fc:22,win:{f:'40 kN（約 4.1 t）',r:R,b:105,m:'1,700 kg'},src:[used,usedD]},
{id:'pb400a',mk:'pb',n:'400（初代）',s:'カミンズ　370馬力',pic:'pb600',w:1,
 eng:QSL,kw:276,ps:370,tq:'1,519 Nm（1,500 rpm）',len:9010,body:2500,trk:4206,til:[5500],ht:[2830],plat:[2120,1920],wt:[7340],gw:[11800],pl:[1500],sp:[23],tank:260,fc:19,
 src:[['取扱説明書 400（英語、販売店のサイト）','https://telemet.com/_manuals/Pistenbully/PB400/400-ab-010815_en.pdf']]},
{id:'pb400f',mk:'pb',n:'400 4F',s:'カミンズ　405馬力',pic:'pb600',w:1,
 eng:QSL,kw:298,ps:405,tq:'1,627 Nm（1,500 rpm）',len:9010,body:2500,trk:4206,bl:[5260,4420],til:[5500,6400],ht:[2830,3280],clr:350,wt:[8045,10040],gw:[11800,12200],pl:[1500,2500],sp:[21,19],wsp:17,tank:260,fc:19,win:{f:'40 kN（約 4.1 t）',r:R,b:130,m:'1,900 kg'},
 src:[['カタログ 2018年1月（英語）',P+'7/0/d/a/70da8ac8003d8ecf19a1fd2bb112c830ad7b2f0f/PistenBully_400_Prospekt_EN.pdf'],['データシート（ドイツ語）',P+'5/5/b/6/55b650c2753ade1f08793cfe479daaab74bfea25/PistenBully_400_Datenblatt_DE.pdf']]},
{id:'pb400p',mk:'pb',n:'400 パークプロ 4F',s:'カミンズ　405馬力',pic:'pb600',
 eng:QSL,kw:298,ps:405,tq:'1,627 Nm（1,500 rpm）',len:9010,body:2500,trk:4206,bl:[5580,4440],til:[5500,6400],ht:[2830],clr:350,plat:[2120,1920],wt:[8045],gw:[11800],pl:[1500],sp:[19],tank:260,fc:19,
 src:[['カタログ 2018年1月（英語）',P+'2/2/0/5/22055f54e38737e7506387dc849b0041c4f073ae/PistenBully_400_ParkPro_Prospekt_EN.pdf'],['データシート（ドイツ語）',P+'d/0/d/e/d0de60345c33175a171d344a64cc31cfe2050aae/PistenBully_400_ParkPro_Datenblatt_DE.pdf']]},
{id:'pb400n',mk:'pb',n:'400（現行）',s:'カミンズ　435馬力',pic:'pb600',w:1,
 eng:'カミンズ L9（6気筒 8.9 L）',kw:320,ps:435,tq:'1,846 Nm（1,500 rpm）',len:9090,body:2490,trk:4210,bl:[5260,4420],til:[5500],ht:[2820,3290],clr:350,plat:[2120,1920],bare:[5980,8260],ow:[9940,12510],gw:[13500,14200],pl:[2500,2500],sp:[21,19],wsp:17,tank:240,tk2:120,fc:19.5,ad:36,win:{f:'40 kN（約 4 t）',r:R,b:135,m:'2,090 kg'},
 src:[['データシート（英語）',P+'2/e/e/c/2eec4bce308e343f5ca4924063aba363f47a37ef/260415__Datenblatt_PB400_W_EN.pdf'],['前の版のデータシート。全長とブレードの幅（英語）',P+'b/f/7/d/bf7ddbe70cedfb2c7c79fe66dc26d5b05cbf22ee/Datenblatt_400_291x204mm_EN_AWB.pdf']]},
{id:'pb400q',mk:'pb',n:'400 パークプロ（現行）',s:'カミンズ　435馬力',pic:'pb600',w:1,
 eng:'カミンズ L9（6気筒 8.9 L）',kw:320,ps:435,tq:'1,846 Nm（1,500 rpm）',body:2490,trk:4210,bl:[4700],til:[5500],ht:[2820,3290],clr:350,plat:[2120,1920],bare:[6320,8600],ow:[10495,12995],gw:[13500,14200],pl:[2500,2500],sp:[19,19],wsp:17,tank:360,fc:19.5,ad:36,win:{f:'40 kN（約 4 t）',r:R,b:135,m:'2,090 kg'},
 src:[['データシート（英語）',P+'9/e/4/d/9e4d594bd02b531d7c1a23611a28f91cba20a4ea/260415__Datenblatt_PB400_ParkPro_W_EN.pdf']]},
{id:'pb600a',mk:'pb',n:'600（初代）',s:'ベンツ　400馬力',pic:'pb600',w:1,
 eng:OM460,kw:295,ps:400,tq:'1,900 Nm（1,300 rpm）',len:9130,body:2500,trk:4206,til:[5500,6400],ht:[2880,3280],clr:350,wt:[8045,10115],gw:[12500,12500],pl:[1500,2500],sp:[23,20],wsp:17,tank:220,tk2:80,fc:20,win:{f:'40 kN（約 4.1 t）',r:R,b:129.8,m:'1,900 kg'},
 src:[['カタログ 2010年3月（英語、販売店のサイト）','https://antravers.ru/d/302455/d/kgf_20s_pb600_2010_gb_rz_dl.pdf']]},
{id:'pb600s',mk:'pb',n:'600 SCR',s:'ベンツ　455馬力',pic:'pb600',w:1,
 eng:OM460,kw:335,ps:455,tq:'2,200 Nm（1,300 rpm）',len:9130,body:2500,trk:4206,bl:[5260,4420],til:[5500,6050],ht:[2880,3280],clr:350,wt:[8500,10800],gw:[12500,13500],pl:[1500,2500],sp:[23,20],wsp:17,tank:275,fc:20,ad:40,win:{f:'45 kN（約 4.6 t）',r:R,b:130,m:'2,185 kg'},
 src:[['カタログ 2013年3月（英語、販売店のサイト）','https://rolba.pkomarek.cz/files/pistenbully600b.pdf']]},
{id:'pb600n',mk:'pb',n:'600（現行）',s:'カミンズ　461馬力',pic:'pb600',w:1,
 eng:X12,kw:339,ps:461,tq:'2,250 Nm（1,200 rpm）',len:8920,body:2500,trk:4210,bl:[5250,4410],til:[5480,6170],ht:[2880,3280],clr:350,bare:[6520,8930],ow:[10780,13190],gw:[13500,14500],pl:[1500,2500],sp:[23,20],wsp:17,tank:300,tk2:120,fc:19.5,ad:38,win:{f:'45 kN（約 4.6 t）',r:R,b:135,m:'2,110 kg'},
 src:[['データシート（英語）',P+'a/8/9/7/a89723a64173f56b81bc6583094a1aa75e5ff8ab/Datenblatt_PistenBully_600_EN_AWB.pdf'],['データシート（ドイツ語）',P+'4/0/a/c/40ac36a2cd3d5c4f07d4e2a8771fc227ae86bcb5/Datenblatt_PistenBully_600_DE_AWB.pdf']]},
{id:'pb600ps',mk:'pb',n:'600 ポーラ SCR',s:'ベンツ　510馬力',pic:'pb600',w:1,
 eng:OM460,kw:375,ps:510,tq:'2,200 Nm（1,300 rpm）',len:9130,body:2500,trk:4206,bl:[5510,4600],til:[5500,6050],ht:[2880,null],clr:350,wt:[8500,10800],gw:[12500,13500],pl:[1500,2500],sp:[23,20],wsp:17,tank:275,fc:20,ad:40,win:{f:'45 kN（約 4.6 t）',r:R,b:130,m:'2,185 kg'},
 src:[['カタログ 2013年3月（ドイツ語、販売店のサイト）','https://static1.squarespace.com/static/592c1631c534a5adf88fa047/t/5c896fa3f4e1fc8e31044866/1552510902783/broschuere_600_Polar_SCR_de.pdf']]},
{id:'pb600pn',mk:'pb',n:'600 ポーラ（現行）',s:'カミンズ　520馬力',pic:'pb600',w:1,
 eng:X12,kw:382,ps:520,tq:'2,375 Nm（1,200 rpm）',len:8920,body:2500,trk:4210,bl:[5520,4610],til:[5480,6170],ht:[2880,3280],clr:350,bare:[6520,8930],ow:[10780,13190],gw:[13500,14500],pl:[1500,2500],sp:[23,20],wsp:17,tank:300,fc:19.5,ad:38,win:{f:'45 kN（約 4.6 t）',r:R,b:135,m:'2,110 kg'},
 src:[['データシート（ドイツ語）',P+'a/1/7/4/a1746985d6b8ef04b3ce48ef3a2527f0dd0a3d64/Datenblatt_600Polar_DE.pdf'],['データシート（英語）',P+'7/7/1/7/7717940ef3ff72d02d9662034d0c782232008343/Datenblatt_600Polar_EN.pdf']]},
{id:'pb600e',mk:'pb',n:'600 E+',s:'カミンズと電気駆動　520馬力',pic:'pb600',
 eng:X12+'。走行は電気モーター（140 kW）',kw:382,ps:520,tq:'2,375 Nm（1,200 rpm）',body:2500,trk:4210,til:[5500],ht:[2890],clr:350,bare:[7700],ow:[12090],gw:[14500],pl:[1500],sp:[20],tank:300,tk2:120,fc:17,ad:38,
 src:[['データシート（英語）',P+'f/a/0/3/fa03cc1de90c5296373fa1ebac8aa71e3135f5f4/260415__Datenblatt_PB600_E-Plus_EN.pdf']]},
{id:'df370',mk:'oh',n:'DF370',s:'公式の諸元は見つかっていません',pic:'df430',src:[],
 note:'大原鉄工所のサイトや公開資料に、DF370の諸元は見つかりませんでした。取扱説明書や銘板の値が分かれば、下のメモに書いておけます。'},
{id:'df400',mk:'oh',n:'DF400',s:'公式の諸元は見つかっていません',pic:'df430',src:[],
 note:'大原鉄工所のサイトや公開資料に、DF400の諸元は見つかりませんでした。取扱説明書や銘板の値が分かれば、下のメモに書いておけます。',x:[['DF430の前の型として紹介されています','https://scania-griffin.com/customer/1527']]},
{id:'df430',mk:'oh',n:'DF430',s:'2007年から　400馬力以上',pic:'df430',pt:'400馬力以上',til:[6000],
 src:[['大原鉄工所の製品紹介（イプロス）','https://www.ipros.com/product/detail/2000322406'],['大原鉄工所 車両分野の歴史','https://www.oharacorp.jp/%E4%BA%8B%E6%A5%AD%E8%A3%BD%E5%93%81/%E8%BB%8A%E4%B8%A1%E5%88%86%E9%87%8E%E3%81%AE%E6%AD%B4%E5%8F%B2']],
 note:'公式に公開されているのは、出力と作業幅だけでした。ほかの値が分かれば、下のメモに書いておけます。',
 x:[['全幅は、ブレードとローターなしで約 5 m','https://scania-griffin.com/customer/1527'],['エンジンはキャタピラー C13','https://bravo-m.futabanet.jp/articles/-/92470']]},
{id:'cal',mk:'oh',n:'キャリバー',s:'人や物を運ぶ雪上車',
 src:[['大原鉄工所 雪上輸送車（カタログへのリンクがあります）','https://www.oharacorp.jp/%E4%BA%8B%E6%A5%AD%E8%A3%BD%E5%93%81/%E9%9B%AA%E4%B8%8A%E8%BC%B8%E9%80%81%E8%BB%8A']],
 note:'諸元は、大原鉄工所のページにあるカタログで見られます。'},
{id:'sm31',mk:'oh',n:'SM31',s:'公式の諸元は見つかっていません',src:[],
 note:'大原鉄工所のサイトや公開資料に、SM31の諸元は見つかりませんでした。取扱説明書や銘板の値が分かれば、下のメモに書いておけます。'},
];
}
