const mongoose = require('mongoose');

const connectedPageSchema = new mongoose.Schema(
  {
    tenantId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    pageId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    pageName: {
      type: String,
      required: true,
      trim: true,
    },
    pageAccessToken: {
      type: String,
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('ConnectedPage', connectedPageSchema);
