import { Router } from 'express';
import {
  customerRegister,
  customerLogin,
  customerVerifyOTP,
  customerResendOTP,
  customerGetProfile,
  customerUpdateProfile,
  customerAddAddress,
  customerSetDefaultAddress,
  customerDeleteAddress,
} from '../controllers/customerAuth';
import {
  mapsAutocomplete,
  mapsPlaceDetails,
  mapsReverseGeocode,
} from '../controllers/mapsController';
import {
  customerGetProducts,
  customerGetProductById,
  customerGetCategories,
} from '../controllers/customerProducts';
import {
  customerGetCart,
  customerAddToCart,
  customerUpdateCartItem,
  customerRemoveCartItem,
  customerClearCart,
} from '../controllers/customerCart';
import {
  customerCreateOrder,
  customerGetOrders,
  customerGetOrderById,
  customerCancelOrder,
} from '../controllers/customerOrders';
import { authenticateCustomer } from '../middleware/auth';
import { uploadSingleImage } from '../middleware/upload';
import { uploadImage } from '../controllers/uploadController';
import {
  customerGetSettings,
  customerGetPromotions,
  customerValidatePromoCode,
  customerGetProductReviews,
  customerCreateProductReview,
  customerGetNotifications,
  customerMarkNotificationRead,
  customerCreateSupportTicket,
  customerGetSupportTickets,
} from '../controllers/customerExtras';
import { validate } from '../middleware/validate';
import {
  CustomerRegisterSchema,
  CustomerLoginSchema,
  CustomerVerifyOTPSchema,
  CustomerResendOTPSchema,
} from '../validators';

const router = Router();

// ==================== Public Catalog & Store Settings Routes ====================
router.get('/products', customerGetProducts);
router.get('/products/:id', customerGetProductById);
router.get('/products/:id/reviews', customerGetProductReviews);
router.get('/categories', customerGetCategories);
router.get('/settings', customerGetSettings);
router.get('/promotions', customerGetPromotions);
router.post('/promotions/validate', customerValidatePromoCode);

// ==================== Google Maps & Places Proxy Routes ====================
router.get('/maps/autocomplete', mapsAutocomplete);
router.get('/maps/place-details', mapsPlaceDetails);
router.get('/maps/reverse-geocode', mapsReverseGeocode);

// ==================== Customer Auth Routes ====================
router.post('/auth/register', validate(CustomerRegisterSchema), customerRegister);
router.post('/auth/login', validate(CustomerLoginSchema), customerLogin);
router.post('/auth/verify-otp', validate(CustomerVerifyOTPSchema), customerVerifyOTP);
router.post('/auth/resend-otp', validate(CustomerResendOTPSchema), customerResendOTP);

// ==================== Protected Customer Routes ====================
router.use(authenticateCustomer);

// Profile & Addresses
router.get('/auth/profile', customerGetProfile);
router.put('/auth/profile', customerUpdateProfile);
router.post('/auth/address', customerAddAddress);
router.patch('/auth/address/:addressId/default', customerSetDefaultAddress);
router.delete('/auth/address/:addressId', customerDeleteAddress);
router.post('/upload', uploadSingleImage, uploadImage);

// Reviews & Ratings
router.post('/products/:id/reviews', customerCreateProductReview);

// Notifications
router.get('/notifications', customerGetNotifications);
router.patch('/notifications/:id/read', customerMarkNotificationRead);

// Support Tickets
router.get('/support/tickets', customerGetSupportTickets);
router.post('/support/tickets', customerCreateSupportTicket);

// Cart
router.get('/cart', customerGetCart);
router.post('/cart/items', customerAddToCart);
router.put('/cart/items/:itemId', customerUpdateCartItem);
router.delete('/cart/items/:itemId', customerRemoveCartItem);
router.delete('/cart', customerClearCart);

// Orders
router.post('/orders', customerCreateOrder);
router.get('/orders', customerGetOrders);
router.get('/orders/:id', customerGetOrderById);
router.post('/orders/:id/cancel', customerCancelOrder);

export default router;
