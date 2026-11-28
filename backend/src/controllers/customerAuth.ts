import { Request, Response } from 'express';
import { Customer } from '../models/Customer';
import { generateAccessToken, generateRefreshToken } from '../utils/token';

export const customerRegister = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, email, password, phone } = req.body;

    const existing = await Customer.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      res.status(400).json({ success: false, message: 'Email address is already in use. Please log in.' });
      return;
    }

    const customer = await Customer.create({
      name: name.trim(),
      email: email.toLowerCase().trim(),
      password,
      phone: phone ? phone.trim() : '',
      isActive: true,
      totalOrders: 0,
      totalSpentKobo: 0,
      addresses: [],
    });

    const tokenPayload = {
      id: customer._id.toString(),
      email: customer.email,
      role: 'customer',
      type: 'customer' as const,
    };

    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken(tokenPayload);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: {
        customer: {
          id: customer._id,
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          avatar: customer.avatar,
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

export const customerLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const { email, password } = req.body;

    const customer = await Customer.findOne({ email: email.toLowerCase().trim() });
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
      message: 'Login successful',
      data: {
        customer: {
          id: customer._id,
          name: customer.name,
          email: customer.email,
          phone: customer.phone,
          avatar: customer.avatar,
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
