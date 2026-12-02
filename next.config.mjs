/** @type {import('next').NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/projects/meja", destination: "/projects/takar", permanent: true },
      { source: "/Contact", destination: "/#contact", permanent: true },
      { source: "/Education", destination: "/#about", permanent: true },
      { source: "/Skills", destination: "/#about", permanent: true },
    ];
  },
};

export default nextConfig;
