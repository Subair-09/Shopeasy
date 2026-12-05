import { Request, Response } from 'express';
import { CloudinaryService } from '../services/cloudinary';

export const uploadImage = async (req: any, res: Response): Promise<void> => {
  try {
    const folder = req.body?.folder || 'shopeasy/products';
    const rawBase64: string | undefined = req.body?.base64 || req.body?.imageBase64;
    const mimeType: string = req.body?.mimeType || 'image/jpeg';

    // 1. Handle JSON base64 upload (reliable across Expo Go iOS/Android/Web)
    if (rawBase64 && typeof rawBase64 === 'string') {
      const dataUri = rawBase64.startsWith('data:')
        ? rawBase64
        : `data:${mimeType};base64,${rawBase64}`;

      // Guard against excessively large base64 payloads (> 5MB)
      if (dataUri.length > 7 * 1024 * 1024) {
        res.status(400).json({ success: false, message: 'Image is too large. Please choose a smaller photo.' });
        return;
      }

      try {
        const result = await CloudinaryService.uploadBase64(dataUri, folder);
        // Never return a placeholder Unsplash URL if Cloudinary isn't configured — use real data URI instead
        const isMockFallback =
          result.publicId?.includes('mock_') ||
          result.secureUrl?.includes('images.unsplash.com/photo-1523275335684');

        const finalUrl = isMockFallback ? dataUri : result.secureUrl;

        res.status(201).json({
          success: true,
          message: 'Image uploaded successfully',
          data: {
            url: finalUrl,
            publicId: isMockFallback ? `inline_${Date.now()}` : result.publicId,
            format: result.format || 'jpg',
            width: result.width,
            height: result.height,
          },
        });
        return;
      } catch (cloudErr: any) {
        console.warn('[Upload Base64 Cloudinary Fallback]:', cloudErr?.message);
        res.status(201).json({
          success: true,
          message: 'Image saved successfully',
          data: {
            url: dataUri,
            publicId: `inline_${Date.now()}`,
            format: 'jpg',
          },
        });
        return;
      }
    }

    // 2. Handle multipart/form-data file upload
    if (!req.file) {
      res.status(400).json({ success: false, message: 'No image file uploaded' });
      return;
    }

    try {
      const result = await CloudinaryService.uploadBuffer(req.file.buffer, folder);
      const isMockFallback =
        result.publicId?.includes('mock_') ||
        result.secureUrl?.includes('images.unsplash.com/photo-1523275335684');

      const finalUrl = isMockFallback
        ? `data:${req.file.mimetype || 'image/jpeg'};base64,${req.file.buffer.toString('base64')}`
        : result.secureUrl;

      res.status(201).json({
        success: true,
        message: 'Image uploaded successfully',
        data: {
          url: finalUrl,
          publicId: isMockFallback ? `inline_${Date.now()}` : result.publicId,
          format: result.format,
          width: result.width,
          height: result.height,
        },
      });
    } catch (cloudErr: any) {
      console.warn('[Upload Buffer Cloudinary Fallback]:', cloudErr?.message);
      const fallbackDataUri = `data:${req.file.mimetype || 'image/jpeg'};base64,${req.file.buffer.toString('base64')}`;
      res.status(201).json({
        success: true,
        message: 'Image saved successfully',
        data: {
          url: fallbackDataUri,
          publicId: `inline_${Date.now()}`,
          format: 'jpg',
        },
      });
    }
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Image upload failed' });
  }
};

export const uploadMultiple = async (req: any, res: Response): Promise<void> => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ success: false, message: 'No image files uploaded' });
      return;
    }

    const folder = req.body.folder || 'shopeasy/products';
    const uploadPromises = files.map((file) =>
      CloudinaryService.uploadBuffer(file.buffer, folder)
    );

    const results = await Promise.all(uploadPromises);

    res.status(201).json({
      success: true,
      message: `${results.length} images uploaded successfully`,
      data: {
        images: results.map((r) => ({
          url: r.secureUrl,
          publicId: r.publicId,
        })),
        urls: results.map((r) => r.secureUrl),
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message || 'Batch upload failed' });
  }
};

export const deleteImage = async (req: Request, res: Response): Promise<void> => {
  try {
    const { publicId } = req.body;
    if (!publicId) {
      res.status(400).json({ success: false, message: 'publicId is required' });
      return;
    }

    const deleted = await CloudinaryService.deleteImage(publicId);
    res.json({
      success: true,
      message: deleted ? 'Image removed successfully' : 'Could not delete image',
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
