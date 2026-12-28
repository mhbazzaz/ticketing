export default {
  devIndicators: false,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination:
          (process.env.INTERNAL_API ?? "http://127.0.0.1:4000") + "/:path*",
      },
    ];
  },
};
