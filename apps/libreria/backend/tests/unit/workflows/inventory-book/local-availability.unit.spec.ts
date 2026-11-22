import { approvedLocalOffer } from "../../../../src/workflows/inventory-book/local-availability"
const offer = {sameProduct:true,managed:true,backorder:false,localIdentity:true,approval:"LOCAL-1",price:40000,stock:2,reserved:1}
describe("local availability does not bypass source or inventory boundaries",()=>{
  it("requires an approved local price and available physical stock",()=>{
    expect(approvedLocalOffer(offer)).toBe(true)
    for(const change of [{sameProduct:false},{managed:false},{backorder:true},{localIdentity:false},{approval:null},{price:0},{price:NaN},{stock:1},{reserved:Infinity},{reserved:-1}]){
      expect(approvedLocalOffer({...offer,...change})).toBe(false)
    }
  })
})
