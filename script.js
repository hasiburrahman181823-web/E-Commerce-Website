// Tailwind configuration
tailwind.config = {
      darkMode: 'class',
      theme: {
        extend: {
          colors: {
            gold: {
              300: '#fde047',
              400: '#facc15',
              500: '#eab308',
              600: '#ca8a04',
            },
            luxury: {
              50: '#fafafa',
              100: '#f4f4f5',
              800: '#18181b',
              900: '#09090b',
              950: '#030712'
            },
            bkash: '#e2136e',
            nagad: '#f7931e'
          },
          fontFamily: {
            sans: ['Plus Jakarta Sans', 'Hind Siliguri', 'sans-serif'],
          },
          boxShadow: {
            'glow-gold': '0 0 25px -5px rgba(234, 179, 8, 0.4)',
            'glow-rose': '0 0 25px -5px rgba(225, 29, 72, 0.4)',
            'glass': '0 8px 32px 0 rgba(0, 0, 0, 0.08)',
          }
        }
      }
    }

// Application logic
// Products Data
    const sampleProducts = [
      {
        id: 1,
        title: "Smart Watch Ultra 2 with Amoled Display",
        category: "Electronics",
        price: 3200,
        originalPrice: 4500,
        rating: 4.9,
        reviewsCount: 142,
        image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80",
        description: "Ultra HD Curved Display with Sapphire glass, IP68 Waterproof rating, 10-day active battery life, and multi-health monitoring.",
        isNew: true
      },
      {
        id: 2,
        title: "Men's Premium Cotton Royal Panjabi",
        category: "Fashion",
        price: 2450,
        originalPrice: 3200,
        rating: 4.8,
        reviewsCount: 89,
        image: "https://images.unsplash.com/photo-1617137984095-74e4e5e3613f?w=600&auto=format&fit=crop&q=80",
        description: "100% Export-grade combed cotton fabric with hand-embroidered collars. Perfect for weddings and festivals.",
        isNew: true
      },
      {
        id: 3,
        title: "ANC Wireless Noise Cancelling Headphones",
        category: "Electronics",
        price: 1850,
        originalPrice: 2800,
        rating: 4.7,
        reviewsCount: 204,
        image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80",
        description: "40dB Active Noise Cancellation, Lossless High-Res Audio drivers, 40-hour continuous battery backup.",
        isNew: false
      },
      {
        id: 4,
        title: "Luxury Leather Bifold Wallet for Men",
        category: "Accessories",
        price: 850,
        originalPrice: 1200,
        rating: 4.6,
        reviewsCount: 112,
        image: "https://images.unsplash.com/photo-1627123424574-724758594e93?w=600&auto=format&fit=crop&q=80",
        description: "Crafted from genuine full-grain leather, featuring RFID blocking technology and handcrafted stitching.",
        isNew: false
      },
      {
        id: 5,
        title: "Handcrafted Aesthetic Ceramic Mug Set",
        category: "Home",
        price: 1100,
        originalPrice: 1500,
        rating: 4.5,
        reviewsCount: 56,
        image: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=600&auto=format&fit=crop&q=80",
        description: "Eco-friendly premium ceramic glaze mugs, microwave safe, perfect gift for coffee lovers.",
        isNew: false
      },
      {
        id: 6,
        title: "Casual Air-Cushion Running Sneakers",
        category: "Fashion",
        price: 2990,
        originalPrice: 3900,
        rating: 4.9,
        reviewsCount: 178,
        image: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&auto=format&fit=crop&q=80",
        description: "Ultra-breathable flyknit mesh top, responsive air cushion sole for maximum running comfort.",
        isNew: true
      },
      {
        id: 7,
        title: "Minimalist LED Eye-Protection Desk Lamp",
        category: "Home",
        price: 1450,
        originalPrice: 1950,
        rating: 4.4,
        reviewsCount: 38,
        image: "https://images.unsplash.com/photo-1534353436294-0dbd4bdac845?w=600&auto=format&fit=crop&q=80",
        description: "Stepless dimming, touch slider controls, flexible gooseneck arm, built-in wireless phone charger base.",
        isNew: false
      },
      {
        id: 8,
        title: "UV400 Polarized Designer Sunglasses",
        category: "Accessories",
        price: 950,
        originalPrice: 1600,
        rating: 4.8,
        reviewsCount: 95,
        image: "https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=600&auto=format&fit=crop&q=80",
        description: "Lightweight titanium alloy frame with HD anti-glare polarized TAC lenses.",
        isNew: false
      }
    ];

    // App State
    let cart = [];
    let wishlist = [];
    let selectedCategory = 'All';
    let currentSearchTerm = '';
    let currentSort = 'default';
    let appliedDiscountPercent = 0;
    let currentDeliveryCharge = 60;

    const categories = ['All', 'Electronics', 'Fashion', 'Home', 'Accessories'];

    // Initialize App
    window.addEventListener('DOMContentLoaded', () => {
      renderCategories();
      renderProducts();
      updateCartUI();
      updateWishlistUI();
      startHeroSlider();
    });

    // Dark/Light Theme Handler
    function toggleTheme() {
      const html = document.documentElement;
      const icon = document.getElementById('themeIcon');
      if (html.classList.contains('dark')) {
        html.classList.remove('dark');
        icon.className = 'fas fa-moon text-lg';
      } else {
        html.classList.add('dark');
        icon.className = 'fas fa-sun text-lg text-amber-400';
      }
    }

    // Hero Showcase Banner Auto Slider
    function startHeroSlider() {
      let index = 0;
      setInterval(() => {
        index = (index + 1) % sampleProducts.length;
        const item = sampleProducts[index];
        document.getElementById('heroSliderImg').src = item.image;
        document.getElementById('heroSliderTag').innerText = item.category.toUpperCase();
        document.getElementById('heroSliderTitle').innerText = item.title;
        document.getElementById('heroSliderPrice').innerText = `৳${item.price}`;
      }, 4000);
    }

    function renderCategories() {
      const container = document.getElementById('categoryContainer');
      container.innerHTML = categories.map(cat => `
        <button onclick="filterByCategory('${cat}')" 
          class="px-5 py-2.5 rounded-2xl text-xs font-bold transition-all duration-300 flex-shrink-0 ${
            selectedCategory === cat 
              ? 'bg-rose-600 text-white shadow-lg shadow-rose-500/30' 
              : 'bg-white dark:bg-luxury-900 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-luxury-800 border border-gray-200 dark:border-gray-800'
          }">
          ${cat === 'All' ? 'সকল ক্যাটাগরি' : cat}
        </button>
      `).join('');
    }

    function filterByCategory(cat) {
      selectedCategory = cat;
      renderCategories();
      renderProducts();
      updateFilterSummary();
    }

    function handleSearch() {
      currentSearchTerm = document.getElementById('searchInput').value.trim().toLowerCase();
      document.getElementById('clearSearchBtn').classList.toggle('hidden', currentSearchTerm === '');
      renderProducts();
      updateFilterSummary();
    }

    function handleSearchMobile() {
      currentSearchTerm = document.getElementById('searchInputMobile').value.trim().toLowerCase();
      renderProducts();
      updateFilterSummary();
    }

    function clearSearch() {
      document.getElementById('searchInput').value = '';
      document.getElementById('clearSearchBtn').classList.add('hidden');
      currentSearchTerm = '';
      renderProducts();
      updateFilterSummary();
    }

    function handleSortChange() {
      currentSort = document.getElementById('sortSelect').value;
      renderProducts();
    }

    function resetFilters() {
      selectedCategory = 'All';
      currentSearchTerm = '';
      currentSort = 'default';
      document.getElementById('searchInput').value = '';
      document.getElementById('sortSelect').value = 'default';
      renderCategories();
      renderProducts();
      updateFilterSummary();
    }

    function updateFilterSummary() {
      const summaryElem = document.getElementById('filterSummary');
      const textElem = document.getElementById('filterSummaryText');
      if (selectedCategory !== 'All' || currentSearchTerm !== '') {
        summaryElem.classList.remove('hidden');
        summaryElem.classList.add('flex');
        textElem.innerText = `ফিল্টারিং: ${selectedCategory !== 'All' ? 'ক্যাটাগরি (' + selectedCategory + ')' : ''} ${currentSearchTerm ? 'খোঁজা হচ্ছে "' + currentSearchTerm + '"' : ''}`;
      } else {
        summaryElem.classList.add('hidden');
        summaryElem.classList.remove('flex');
      }
    }

    function getFilteredProducts() {
      return sampleProducts.filter(product => {
        const matchesCategory = selectedCategory === 'All' || product.category === selectedCategory;
        const matchesSearch = product.title.toLowerCase().includes(currentSearchTerm) || 
                              product.category.toLowerCase().includes(currentSearchTerm);
        return matchesCategory && matchesSearch;
      }).sort((a, b) => {
        if (currentSort === 'price-low') return a.price - b.price;
        if (currentSort === 'price-high') return b.price - a.price;
        if (currentSort === 'rating') return b.rating - a.rating;
        return 0;
      });
    }

    function renderProducts() {
      const grid = document.getElementById('productGrid');
      const noProductsMsg = document.getElementById('noProductsMessage');
      const products = getFilteredProducts();

      if (products.length === 0) {
        grid.innerHTML = '';
        noProductsMsg.classList.remove('hidden');
        return;
      }

      noProductsMsg.classList.add('hidden');
      grid.innerHTML = products.map(product => {
        const inWishlist = wishlist.includes(product.id);
        const discountPercent = Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100);

        return `
          <div class="glass-card rounded-3xl border border-gray-100 dark:border-gray-800/80 shadow-sm hover:shadow-2xl transition-all duration-500 flex flex-col justify-between overflow-hidden group">
            
            <div class="relative overflow-hidden aspect-square bg-gray-100 dark:bg-luxury-800 cursor-pointer" onclick="openQuickView(${product.id})">
              <img src="${product.image}" alt="${product.title}" class="w-full h-full object-cover group-hover:scale-110 transition duration-700">
              
              <!-- Floating Badges -->
              <div class="absolute top-3 left-3 flex flex-col gap-1.5 z-10">
                ${product.isNew ? `<span class="bg-rose-600 text-white text-[9px] font-black px-2.5 py-1 rounded-full shadow-lg shadow-rose-600/30">NEW</span>` : ''}
                <span class="bg-amber-500 text-white text-[9px] font-black px-2.5 py-1 rounded-full shadow-lg shadow-amber-500/30">-${discountPercent}%</span>
              </div>

              <!-- Wishlist Toggle -->
              <button onclick="event.stopPropagation(); toggleWishlist(${product.id})" class="absolute top-3 right-3 w-9 h-9 rounded-2xl bg-white/80 dark:bg-luxury-900/80 backdrop-blur-md text-gray-700 dark:text-gray-200 hover:text-rose-500 flex items-center justify-center transition shadow-md z-10">
                <i class="${inWishlist ? 'fas text-rose-500' : 'far'} fa-heart"></i>
              </button>

              <!-- Hover Overlay -->
              <div class="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition duration-300 flex items-end justify-center p-3">
                <span class="bg-white/90 dark:bg-luxury-900/90 text-gray-900 dark:text-white text-xs font-bold px-4 py-2 rounded-xl shadow-lg backdrop-blur-md flex items-center space-x-1.5">
                  <i class="fas fa-eye text-xs text-rose-500"></i>
                  <span>Quick View</span>
                </span>
              </div>
            </div>

            <!-- Card Body -->
            <div class="p-4 sm:p-5 flex-1 flex flex-col justify-between">
              <div>
                <span class="text-[9px] uppercase font-black text-rose-500 tracking-widest">${product.category}</span>
                <h3 class="font-extrabold text-gray-900 dark:text-white text-xs sm:text-sm line-clamp-2 mt-1 hover:text-rose-500 transition cursor-pointer" onclick="openQuickView(${product.id})">
                  ${product.title}
                </h3>
                
                <div class="flex items-center space-x-1 mt-2">
                  <div class="text-amber-400 text-xs">
                    <i class="fas fa-star"></i>
                  </div>
                  <span class="text-xs font-black text-gray-800 dark:text-gray-200">${product.rating}</span>
                  <span class="text-[10px] text-gray-400">(${product.reviewsCount})</span>
                </div>
              </div>

              <div class="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800/60 flex items-center justify-between">
                <div>
                  <span class="text-base sm:text-lg font-black text-gray-900 dark:text-white">৳${product.price}</span>
                  <span class="text-xs text-gray-400 line-through block -mt-1">৳${product.originalPrice}</span>
                </div>

                <button onclick="addToCart(${product.id})" class="bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-rose-600 dark:hover:bg-rose-500 dark:hover:text-white p-3 rounded-2xl transition duration-300 shadow-md">
                  <i class="fas fa-shopping-bag text-xs"></i>
                </button>
              </div>
            </div>

          </div>
        `;
      }).join('');
    }

    // Cart Operations
    function addToCart(productId) {
      const existing = cart.find(item => item.id === productId);
      const product = sampleProducts.find(p => p.id === productId);

      if (existing) {
        existing.quantity += 1;
      } else {
        cart.push({ ...product, quantity: 1 });
      }

      updateCartUI();
      showToast(`"${product.title.substring(0, 18)}..." কার্টে যোগ হয়েছে!`);
    }

    function updateCartQuantity(productId, delta) {
      const index = cart.findIndex(item => item.id === productId);
      if (index > -1) {
        cart[index].quantity += delta;
        if (cart[index].quantity <= 0) cart.splice(index, 1);
      }
      updateCartUI();
    }

    function removeFromCart(productId) {
      cart = cart.filter(item => item.id !== productId);
      updateCartUI();
    }

    function resetCart() {
      cart = [];
      appliedDiscountPercent = 0;
      document.getElementById('promoCodeInput').value = '';
      document.getElementById('promoMessage').classList.add('hidden');
      updateCartUI();
    }

    function updateCartUI() {
      const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
      const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      const discountAmount = Math.round(subtotal * (appliedDiscountPercent / 100));
      const grandTotal = subtotal > 0 ? (subtotal - discountAmount + currentDeliveryCharge) : 0;

      const badge = document.getElementById('wishlistBadge');
      
      document.getElementById('cartBadge').innerText = totalItems;
      document.getElementById('cartDrawerCount').innerText = totalItems;
      document.getElementById('headerCartTotal').innerText = `৳${subtotal}`;

      document.getElementById('cartSubtotal').innerText = `৳${subtotal}`;
      document.getElementById('cartDiscount').innerText = `-৳${discountAmount}`;
      document.getElementById('cartDelivery').innerText = `৳${currentDeliveryCharge}`;
      document.getElementById('cartTotal').innerText = `৳${grandTotal}`;
      document.getElementById('checkoutFinalTotal').innerText = `৳${grandTotal}`;

      const listContainer = document.getElementById('cartItemsList');
      if (cart.length === 0) {
        listContainer.innerHTML = `
          <div class="text-center py-16">
            <i class="fas fa-shopping-bag text-5xl text-gray-300 dark:text-gray-700 mb-3"></i>
            <p class="text-gray-500 font-bold text-xs">আপনার ব্যাগটি খালি!</p>
          </div>
        `;
        document.getElementById('checkoutBtn').disabled = true;
        document.getElementById('checkoutBtn').classList.add('opacity-50', 'cursor-not-allowed');
      } else {
        document.getElementById('checkoutBtn').disabled = false;
        document.getElementById('checkoutBtn').classList.remove('opacity-50', 'cursor-not-allowed');

        listContainer.innerHTML = cart.map(item => `
          <div class="py-3.5 flex items-center justify-between gap-3">
            <img src="${item.image}" alt="${item.title}" class="w-14 h-14 object-cover rounded-2xl border border-gray-100 dark:border-gray-800">
            <div class="flex-1 min-w-0">
              <h4 class="text-xs font-extrabold text-gray-900 dark:text-white truncate">${item.title}</h4>
              <p class="text-xs text-rose-500 font-black mt-0.5">৳${item.price}</p>
            </div>
            
            <div class="flex items-center space-x-1.5 bg-gray-100 dark:bg-luxury-800 rounded-xl p-1">
              <button onclick="updateCartQuantity(${item.id}, -1)" class="w-5 h-5 bg-white dark:bg-luxury-900 text-gray-800 dark:text-white rounded-lg flex items-center justify-center text-xs font-bold">-</button>
              <span class="text-xs font-extrabold px-1 text-gray-900 dark:text-white">${item.quantity}</span>
              <button onclick="updateCartQuantity(${item.id}, 1)" class="w-5 h-5 bg-white dark:bg-luxury-900 text-gray-800 dark:text-white rounded-lg flex items-center justify-center text-xs font-bold">+</button>
            </div>

            <button onclick="removeFromCart(${item.id})" class="text-gray-400 hover:text-rose-500 text-xs p-1">
              <i class="fas fa-trash-alt"></i>
            </button>
          </div>
        `).join('');
      }
    }

    function applyPromoCode() {
      const code = document.getElementById('promoCodeInput').value.trim().toUpperCase();
      const msgElem = document.getElementById('promoMessage');

      if (code === 'LUXE2026') {
        appliedDiscountPercent = 15;
        msgElem.innerText = '১৫% ডিসকাউন্ট যোগ করা হয়েছে!';
        msgElem.className = 'text-xs font-bold text-emerald-500 block';
      } else {
        appliedDiscountPercent = 0;
        msgElem.innerText = 'ইনভ্যালিড কোড!';
        msgElem.className = 'text-xs font-bold text-rose-500 block';
      }
      updateCartUI();
    }

    // Wishlist logic
    function toggleWishlist(productId) {
      const index = wishlist.indexOf(productId);
      if (index > -1) {
        wishlist.splice(index, 1);
        showToast("পছন্দের তালিকা থেকে সরানো হয়েছে!");
      } else {
        wishlist.push(productId);
        showToast("পছন্দের তালিকায় যোগ হয়েছে!");
      }
      updateWishlistUI();
      renderProducts();
    }

    function updateWishlistUI() {
      const badge = document.getElementById('wishlistBadge');
      badge.innerText = wishlist.length;
      if (wishlist.length > 0) {
        badge.classList.remove('scale-0');
        badge.classList.add('scale-100');
      } else {
        badge.classList.remove('scale-100');
        badge.classList.add('scale-0');
      }

      const container = document.getElementById('wishlistItemsList');
      if (wishlist.length === 0) {
        container.innerHTML = `<p class="text-center text-gray-400 text-xs py-8">কোনো পণ্য পছন্দ তালিকায় নেই।</p>`;
        return;
      }

      const items = sampleProducts.filter(p => wishlist.includes(p.id));
      container.innerHTML = items.map(p => `
        <div class="py-3 flex items-center justify-between gap-3">
          <img src="${p.image}" class="w-12 h-12 rounded-xl object-cover">
          <div class="flex-1">
            <h4 class="text-xs font-extrabold text-gray-900 dark:text-white truncate">${p.title}</h4>
            <span class="text-xs text-rose-500 font-bold">৳${p.price}</span>
          </div>
          <button onclick="addToCart(${p.id})" class="bg-rose-600 text-white text-xs font-bold px-3 py-1.5 rounded-xl">
            Add to Cart
          </button>
        </div>
      `).join('');
    }

    // Modal Visibility & Navigation Controls
    function openQuickView(productId) {
      const p = sampleProducts.find(item => item.id === productId);
      const content = document.getElementById('quickViewContent');
      
      content.innerHTML = `
        <div class="rounded-2xl overflow-hidden aspect-square bg-gray-100 dark:bg-luxury-800">
          <img src="${p.image}" alt="${p.title}" class="w-full h-full object-cover">
        </div>
        <div class="flex flex-col justify-between">
          <div>
            <span class="text-[10px] font-black text-rose-500 uppercase tracking-widest">${p.category}</span>
            <h2 class="text-xl font-black text-gray-900 dark:text-white mt-1">${p.title}</h2>
            
            <div class="flex items-center space-x-1 my-2 text-xs text-amber-400">
              <i class="fas fa-star"></i>
              <span class="font-bold text-gray-800 dark:text-gray-200">${p.rating} (${p.reviewsCount} verified reviews)</span>
            </div>

            <p class="text-xs text-gray-500 dark:text-gray-400 my-3 leading-relaxed">${p.description}</p>
            
            <div class="text-2xl font-black text-gray-900 dark:text-white mb-4">
              ৳${p.price} 
              <span class="text-xs text-gray-400 line-through">৳${p.originalPrice}</span>
            </div>
          </div>
          
          <div class="flex gap-2">
            <button onclick="addToCart(${p.id}); closeQuickView();" class="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-extrabold py-3 rounded-2xl text-xs transition shadow-lg shadow-rose-500/30">
              <i class="fas fa-shopping-bag mr-1.5"></i> কার্টে যোগ করুন
            </button>
            <button onclick="toggleWishlist(${p.id})" class="px-4 border border-gray-200 dark:border-gray-700 rounded-2xl text-gray-600 dark:text-gray-300 hover:text-rose-500">
              <i class="far fa-heart"></i>
            </button>
          </div>
        </div>
      `;

      document.getElementById('quickViewModal').classList.remove('hidden');
    }

    function closeQuickView() {
      document.getElementById('quickViewModal').classList.add('hidden');
    }

    function toggleCartDrawer() {
      document.getElementById('cartDrawer').classList.toggle('hidden');
    }

    function toggleWishlistModal() {
      document.getElementById('wishlistModal').classList.toggle('hidden');
    }

    function proceedToCheckout() {
      if (cart.length === 0) return;
      toggleCartDrawer();
      goToCheckoutStep(1);
      document.getElementById('checkoutModal').classList.remove('hidden');
    }

    function closeCheckout() {
      document.getElementById('checkoutModal').classList.add('hidden');
    }

    function goToCheckoutStep(step) {
      document.getElementById('checkoutStep1').classList.add('hidden');
      document.getElementById('checkoutStep2').classList.add('hidden');
      document.getElementById('checkoutStep3').classList.add('hidden');

      const bar = document.getElementById('checkoutProgressBar');
      const s1 = document.getElementById('step1Indicator');
      const s2 = document.getElementById('step2Indicator');
      const s3 = document.getElementById('step3Indicator');

      if (step === 1) {
        document.getElementById('checkoutStep1').classList.remove('hidden');
        bar.style.width = '33%';
        s1.className = 'text-rose-500 font-bold';
        s2.className = 'text-gray-400';
        s3.className = 'text-gray-400';
      } else if (step === 2) {
        document.getElementById('checkoutStep2').classList.remove('hidden');
        bar.style.width = '66%';
        s1.className = 'text-emerald-500 font-bold';
        s2.className = 'text-rose-500 font-bold';
        s3.className = 'text-gray-400';
      } else if (step === 3) {
        document.getElementById('checkoutStep3').classList.remove('hidden');
        bar.style.width = '100%';
        s1.className = 'text-emerald-500 font-bold';
        s2.className = 'text-emerald-500 font-bold';
        s3.className = 'text-emerald-500 font-bold';
      }
    }

    function updateDeliveryCharge(val) {
      currentDeliveryCharge = parseInt(val);
      updateCartUI();
    }

    function handleShippingSubmit(e) {
      e.preventDefault();
      goToCheckoutStep(2);
    }

    function completeOrder() {
      const orderId = '#BD-' + Math.floor(100000 + Math.random() * 900000);
      document.getElementById('successOrderId').innerText = orderId;
      document.getElementById('orderDate').innerText = new Date().toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
      });
      goToCheckoutStep(3);
    }

    function showToast(msg) {
      const toast = document.getElementById('toast');
      document.getElementById('toastMessage').innerText = msg;
      toast.classList.remove('translate-y-24', 'opacity-0');
      toast.classList.add('translate-y-0', 'opacity-100');

      setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('translate-y-24', 'opacity-0');
      }, 2500);
    }
