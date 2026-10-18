import {defineMiddlewares,authenticate} from '@medusajs/framework/http'
export default defineMiddlewares({routes:[{matcher:'/store/mercadopago/sessions/:id',method:'GET',middlewares:[authenticate('customer',['session','bearer'])]}]})
