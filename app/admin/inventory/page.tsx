
'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useGetProductsQuery } from '@/lib/generated'
import ProductFormDrawer from '@/app/components/ProductFormDrawer'
import { formatMoney } from '@/lib/money'

export default function AdminInventoryPage() {
  const { data: session, status } = useSession()
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  const { data: productsData, isLoading: productsLoading } = useGetProductsQuery()

  if (status === 'loading') {
    return <div className="p-8 font-medium text-gray-500">Authenticating access levels...</div>
  }

  if (!session || session?.user?.role !== 'ADMIN') {
    return (
      <div className="p-8 max-w-md mx-auto text-center mt-20 border rounded-xl bg-red-50 text-red-700 border-red-200">
        <h2 className="text-lg font-bold">Access Denied</h2>
        <p className="text-sm mt-1">You do not possess the administrative privileges required to look at store assets.</p>
      </div>
    )
  }

  return (
    <main className="p-8 max-w-7xl mx-auto space-y-6 relative min-h-screen">
      
      {/* 🌟 Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b pb-5 gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Product Inventory Dashboard</h1>
          <p className="text-sm text-gray-500">Manage catalog parameters, modify items, and monitor active stock margins.</p>
        </div>
        <button
          onClick={() => setIsDrawerOpen(true)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-4 py-2 rounded-lg text-sm transition shadow-sm"
        >
          + Add New Product
        </button>
      </div>

      {/* 📊 Inventory Grid Data Table */}
      <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-sm">
        {productsLoading ? (
          <div className="p-12 text-center text-sm text-gray-400">Querying product catalog tables...</div>
        ) : !productsData?.products || productsData.products.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-400">No active products detected in your store inventory ledger.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gray-50 border-b border-gray-200 text-gray-500 font-semibold uppercase tracking-wider text-xs">
                  <th className="p-4">Product Details</th>
                  <th className="p-4">Price</th>
                  <th className="p-4">Stock Margins</th>
                  <th className="p-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-150 text-gray-700">
                {productsData.products.map((product) => (
                  <tr key={product.id} className="hover:bg-gray-50 transition-colors">
                    <td className="p-4">
                      <div className="font-semibold text-gray-900">{product.name}</div>
                      <div className="text-gray-400 text-xs mt-0.5 line-clamp-1 max-w-sm">{product.description}</div>
                    </td>
                    <td className="p-4 font-mono font-medium text-gray-900">{formatMoney(product.price)}</td>
                    <td className="p-4 font-mono">{product.stock} units</td>
                    <td className="p-4">
                      {product.stock === 0 ? (
                        <span className="bg-red-50 text-red-700 px-2 py-1 rounded text-xs font-semibold border border-red-200">Out of Stock</span>
                      ) : product.stock <= 5 ? (
                        <span className="bg-amber-50 text-amber-700 px-2 py-1 rounded text-xs font-semibold border border-amber-200">Low Stock</span>
                      ) : (
                        <span className="bg-green-50 text-green-700 px-2 py-1 rounded text-xs font-semibold border border-green-200">Active</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ProductFormDrawer
        key={isDrawerOpen ? 'open' : 'closed'}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />
    </main>
  )
}
