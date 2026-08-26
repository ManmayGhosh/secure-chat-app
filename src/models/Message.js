const mongoose = require('mongoose');

const messageSchema = new mongoose.Schema(
  {
    room: {
      type: String,
      required: true,
      default: 'general',
      trim: true,
      maxlength: 100,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderUsername: {
      type: String,
      required: true,
    },
    // Content is stored AFTER server-side sanitization (see xss utils) —
    // never trust/store raw client HTML.
    content: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    edited: {
      type: Boolean,
      default: false,
    },
    deleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

messageSchema.index({ room: 1, createdAt: -1 });

// Shape returned to clients — never expose raw Mongo internals unnecessarily
messageSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    room: this.room,
    sender: this.sender,
    senderUsername: this.senderUsername,
    content: this.deleted ? '[deleted]' : this.content,
    edited: this.edited,
    deleted: this.deleted,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('Message', messageSchema);
