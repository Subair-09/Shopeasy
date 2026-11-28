import { Request, Response } from 'express';
import { Customer } from '../models/Customer';
import { generateAccessToken, generateRefreshToken } from '../utils/token';
import { EmailService } from '../services/email';

export const customerRegister = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, email, password, phone } = req.body;
    const normalizedEmail = (email || '').toLowerCase().trim();

    const existing = await Customer.findOne({ email: normalizedEmail });
    if (existing && existing.isVerified) {
      res.status(400).json({ success: false, message: 'Email address is already in use. Please log in.' });
      return;
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    let customer;
    if (existing && !existing.isVerified) {
      existing.name = name.trim();
      existing.password = password;
      existing.phone = phone ? phone.trim() : '';
      existing.otpCode = otpCode;
      existing.otpExpiresAt = otpExpiresAt;
      customer = await existing.save();
    } else {
      customer = await Customer.create({
        name: name.trim(),
        email: normalizedEmail,
        password,
        phone: phone ? phone.trim() : '',
        isActive: true,
        isVerified: false,
        otpCode,
        otpExpiresAt,
        totalOrders: 0,
        totalSpentKobo: 0,
        addresses: [],
      });
    }

    // Send verification code via Resend
    const emailResult = await EmailService.sendOTPEmail(normalizedEmail, otpCode, customer.name);

    res.status(201).json({
      success: true,
      message: emailResult.success
        ? 'A 6-digit verification code has been sent to your email.'
        : `Verification code generated. (Email notice: ${emailResult.error || 'Check inbox'})`,
      data: {
        email: customer.email,
        name: customer.name,
        requiresOtp: true,
        otpSent: emailResult.success,
        debugOtp: otpCode,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;
    const normalizedEmail = (email || '').toLowerCase().trim();

    const customer = await Customer.findOne({ email: normalizedEmail });
    if (!customer) {
      res.status(401).json({ success: false, message: 'No account found with this email. Please sign up.' });
      return;
    }

    if (!customer.isActive) {
      res.status(403).json({ success: false, message: 'Account is deactivated. Contact customer support.' });
      return;
    }

    const isMatch = await customer.comparePassword(password);
    if (!isMatch) {
      res.status(401).json({ success: false, message: 'Incorrect password. Please try again.' });
      return;
    }

    // Generate 6-digit OTP code for login 2FA verification
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    customer.otpCode = otpCode;
    customer.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await customer.save();

    // Send OTP via Resend
    const emailResult = await EmailService.sendOTPEmail(normalizedEmail, otpCode, customer.name);

    res.json({
      success: true,
      message: emailResult.success
        ? 'A 6-digit verification code has been sent to your email.'
        : `Verification code generated. (Email notice: ${emailResult.error || 'Check inbox'})`,
      data: {
        email: customer.email,
        name: customer.name,
        requiresOtp: true,
        otpSent: emailResult.success,
        debugOtp: otpCode,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerVerifyOTP = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, code } = req.body;
    const normalizedEmail = (email || '').toLowerCase().trim();
    const cleanCode = (code || '').toString().trim();

    const customer = await Customer.findOne({ email: normalizedEmail });
    if (!customer) {
      res.status(404).json({ success: false, message: 'Customer account not found.' });
      return;
    }

    if (!customer.otpCode || !customer.otpExpiresAt) {
      res.status(400).json({ success: false, message: 'No pending verification code. Please request a new code.' });
      return;
    }

    if (new Date() > new Date(customer.otpExpiresAt)) {
      res.status(400).json({ success: false, message: 'Verification code has expired. Please tap Resend Code.' });
      return;
    }

    if (customer.otpCode !== cleanCode) {
      res.status(400).json({ success: false, message: 'Invalid verification code. Please check your email and try again.' });
      return;
    }

    // OTP is valid - mark verified and log customer in
    customer.isVerified = true;
    customer.otpCode = undefined;
    customer.otpExpiresAt = undefined;
    customer.lastLogin = new Date();
    await customer.save();

    const tokenPayload = {
      id: customer._id.toString(),
      email: customer.email,
      role: 'customer',
      type: 'customer' as const,
    };

    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    res.json({
      success: true,
      message: 'Email verified successfully! Welcome to ShopEasy.',
      data: {
        customer: {
          id: customer._id,
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          avatar: customer.avatar,
          isVerified: customer.isVerified,
          addresses: customer.addresses || [],
        },
        accessToken,
        refreshToken,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerResendOTP = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email } = req.body;
    const normalizedEmail = (email || '').toLowerCase().trim();

    const customer = await Customer.findOne({ email: normalizedEmail });
    if (!customer) {
      res.status(404).json({ success: false, message: 'Customer account not found.' });
      return;
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    customer.otpCode = otpCode;
    customer.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await customer.save();

    const emailResult = await EmailService.sendOTPEmail(normalizedEmail, otpCode, customer.name);

    res.json({
      success: true,
      message: 'A new 6-digit verification code has been sent to your email.',
      data: {
        email: customer.email,
        otpSent: emailResult.success,
        debugOtp: otpCode,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerGetProfile = async (req: any, res: Response): Promise<void> => {
  try {
    res.json({
      success: true,
      data: {
        customer: req.customer,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerUpdateProfile = async (req: any, res: Response): Promise<void> => {
  try {
    const { name, phone, avatar } = req.body;
    const customer = req.customer;

    if (name) customer.name = name;
    if (phone) customer.phone = phone;
    if (avatar) customer.avatar = avatar;

    await customer.save();

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: { customer },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const customerAddAddress = async (req: any, res: Response): Promise<void> => {
  try {
    const customer = req.customer;
    const { title = 'Home', street, city, state, isDefault } = req.body;

    if (!street || !city || !state) {
      res.status(400).json({ success: false, message: 'Street, city, and state are required' });
      return;
    }

    if (!customer.addresses) {
      customer.addresses = [];
    }

    if (isDefault) {
      customer.addresses.forEach((a: any) => (a.isDefault = false));
    }

    customer.addresses.push({
      title,
      street,
      city,
      state,
      isDefault: isDefault || customer.addresses.length === 0,
    });

    await customer.save();

    res.status(201).json({
      success: true,
      message: 'Address added successfully',
      data: { addresses: customer.addresses },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
